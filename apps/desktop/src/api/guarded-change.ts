import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { ApiClientError } from "./orpc-client";

const rejections = new Set<string>([
  ...Object.values(RUNTIME_ERROR_CODES), "Http:InvalidInput", "Http:ForbiddenCrossSite",
  "Preset:NotFound", "Preset:Forbidden", "Crew:NotFound", "Crew:Forbidden", "Crew:InvalidMembers",
  "Crew:ForbiddenPresetScope", "Runtime:TargetBlocked",
]);
rejections.delete(RUNTIME_ERROR_CODES.OutcomeUnknown);
rejections.delete(RUNTIME_ERROR_CODES.CancelUnconfirmed);

export function changeRejected(error: unknown) {
  return error instanceof ApiClientError && error.status !== undefined &&
    [400, 403, 404, 409].includes(error.status) && rejections.has(error.errorInfo.code ?? "");
}

// Retain only a comparison token: instance arguments and scripts may contain private values.
export async function comparison(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).join(".");
}

export class ChangeNotSent extends Error {}

export class OutstandingChange extends Error {
  readonly subject: string;
  readonly check: () => Promise<boolean>;
  constructor(subject: string, check: () => Promise<boolean>) {
    super("Outstanding change");
    this.subject = subject;
    this.check = check;
  }
}

export function pendingChange<T>(key: string, describe: (original: T) => string, read: (original: T) => Promise<boolean>) {
  const storageKey = "workloom:change:v1:" + key;
  const identity = localStorage.getItem(storageKey);
  if (!identity) return;
  const original: T = JSON.parse(identity).target;
  return new OutstandingChange(describe(original), async () => {
    if (!await read(original) || localStorage.getItem(storageKey) !== identity) return false;
    localStorage.removeItem(storageKey);
    return true;
  });
}

// Store target fields only. Never persist login responses, draft content or provider credentials.
export async function guardedChange<T, R>(key: string, target: T, write: () => Promise<R>,
  describe: (original: T) => string, read: (original: T) => Promise<boolean>): Promise<R> {
  const storageKey = "workloom:change:v1:" + key;
  const identity = JSON.stringify({ target, nonce: crypto.randomUUID() });
  function clear() {
    try {
      if (localStorage.getItem(storageKey) === identity) localStorage.removeItem(storageKey);
    } catch {
      // A retained guard permits only a read. The original receipt remains authoritative.
    }
  }
  try {
    const prior = pendingChange(key, describe, read);
    if (prior) throw prior;
    localStorage.setItem(storageKey, identity);
    if (localStorage.getItem(storageKey) !== identity) throw new ChangeNotSent();
  } catch (error) {
    if (error instanceof OutstandingChange) throw error;
    throw new ChangeNotSent();
  }
  try {
    const result = await write();
    clear();
    return result;
  } catch (error) {
    const settingsConflict = key === "settings" && error instanceof ApiClientError &&
      error.status === 409 && error.errorInfo.code === "Http:CONFLICT";
    if (!settingsConflict && !changeRejected(error)) throw pendingChange(key, describe, read) ?? error;
    clear();
    throw error;
  }
}
