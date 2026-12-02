import { appendFile, chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const REDACTED = "[REDACTED]";

const SECRET_KEY_PATTERN = /(api[-_ ]?key|authorization|token|secret|password|cookie)/i;

export function sanitize(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") {
    return value
      .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 " + REDACTED)
      .replace(/\b(authorization)\s*[:=]\s*(?:Bearer|Basic)\s+[^\s,;]+/gi, `$1=${REDACTED}`)
      .replace(/\b(api[-_ ]?key|authorization|token|secret|password|cookie)\s*[:=]\s*[^\s,;]+/gi, `$1=${REDACTED}`);
  }
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitize(entry, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[CIRCULAR]";
    }
    seen.add(value);
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      output[key] = SECRET_KEY_PATTERN.test(key) ? REDACTED : sanitize(entry, seen);
    }
    return output;
  }
  return String(value);
}

export async function writeJsonAtomically(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(sanitize(value), null, 2)}\n`, "utf8");
  await rename(temporaryPath, path);
}

/** JSONL lifecycle event writer: TASK_ACCEPTED -> ... -> VERIFY_PENDING/CLOSED. */
export function createEventWriter(eventsPath: string) {
  let writes = Promise.resolve();
  return {
    write(type: string, data: unknown = {}) {
      const event = JSON.stringify(sanitize({ at: new Date().toISOString(), type, data })) + "\n";
      writes = writes.then(() => appendFile(eventsPath, event, "utf8"));
      return writes;
    },
    flush() {
      return writes;
    },
  };
}

/** Restrict raw session artifacts to the current OS user on POSIX hosts. */
export async function restrictFileAccess(path: string, mode: number) {
  if (process.platform === "win32") {
    return;
  }
  try {
    await chmod(path, mode);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw error;
    }
  }
}
