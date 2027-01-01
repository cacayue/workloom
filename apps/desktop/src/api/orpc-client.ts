import type { ContractRouterClient, Route, Schema } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { requestStarted, type SendContext } from "./send-measurement";
import { CITATION_VERSION, settingsContract, filesystemContract, healthContract, presetsContract, projectsContract, providersContract, runDetailsContract, usageContract, threadsContract, errorEnvelopeSchema, type ErrorInfo } from "@workloom/contracts";

export class ApiClientError extends Error {
  readonly errorInfo: ErrorInfo;
  readonly status: number | undefined;

  constructor(info: ErrorInfo, status?: number) {
    super("API request failed");
    this.name = "ApiClientError";
    this.errorInfo = { ...info, message: "API request failed" };
    this.status = status;
  }
}

function isAbort(error: unknown) {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}


const contract = { usage: usageContract, settings: settingsContract, health: healthContract, filesystem: filesystemContract, presets: presetsContract, providers: providersContract, projects: projectsContract, threads: threadsContract, runDetails: runDetailsContract };
type Procedure = (typeof settingsContract)[keyof typeof settingsContract] | typeof healthContract | (typeof filesystemContract)[keyof typeof filesystemContract]
  | (typeof presetsContract)[keyof typeof presetsContract]
  | (typeof providersContract)[keyof typeof providersContract]
  | (typeof runDetailsContract)[keyof typeof runDetailsContract]
  | (typeof usageContract)[keyof typeof usageContract]
  | (typeof projectsContract)[keyof typeof projectsContract] | (typeof threadsContract)[keyof typeof threadsContract];
const procedures = new Map<string, Procedure>([
  ["health", healthContract] as const,
  ...Object.entries(settingsContract).map(([key, value]) => [`settings.${key}`, value] as const),
  ...Object.entries(filesystemContract).map(([key, value]) => [`filesystem.${key}`, value] as const),
  ...Object.entries(presetsContract).map(([key, value]) => [`presets.${key}`, value] as const),
  ...Object.entries(providersContract).map(([key, value]) => [`providers.${key}`, value] as const),
  ...Object.entries(usageContract).map(([key, value]) => [`usage.${key}`, value] as const),
  ...Object.entries(projectsContract).map(([key, value]) => [`projects.${key}`, value] as const),
  ...Object.entries(threadsContract).map(([key, value]) => [`threads.${key}`, value] as const),
  ...Object.entries(runDetailsContract).map(([key, value]) => [`runDetails.${key}`, value] as const),
]);

type RequestContext = SendContext & { projectListStarted?: () => () => void };

let hostInstance: string | null = null;
const instanceListeners = new Set<() => void>();
function recordHostInstance(response: Response) {
  const next = response.headers.get("x-workloom-instance");
  if (!next || next === hostInstance) return;
  hostInstance = next;
  for (const listener of instanceListeners) listener();
}
export function subscribeHostInstance(listener: () => void) {
  instanceListeners.add(listener);
  return () => { instanceListeners.delete(listener); };
}
export function getHostInstance() {
  return hostInstance;
}

const localHeaders = { "X-Workloom-Local": "1" };
async function requestBody(request: Request, init: RequestInit, context: RequestContext) {
  let response: Response;
  let body: string;
  const finish = requestStarted(request, context);
  let finishProjectList: (() => void) | undefined;
  try {
    const pending = fetch(request, init);
    finishProjectList = context.projectListStarted?.();
    response = await pending;
    recordHostInstance(response);
    body = await response.text();
  } catch (error) {
    finish?.("network_failure");
    if (isAbort(error)) throw error;
    throw new ApiClientError({ code: "Client:NetworkError", message: "Network request failed" });
  } finally {
    finishProjectList?.();
  }
  finish?.("response");
  let data: unknown;
  try { data = JSON.parse(body); } catch {
    throw new ApiClientError({
      code: response.ok ? "Client:InvalidResponse" : "Client:HttpError",
      message: response.ok ? "响应不是有效的 JSON" : `HTTP ${response.status}`,
    }, response.status);
  }
  if (!response.ok) {
    const parsed = errorEnvelopeSchema.safeParse(data);
    throw new ApiClientError(parsed.success ? parsed.data.error : { code: "Client:HttpError", message: `HTTP ${response.status}` }, response.status);
  }
  return { data, response };
}

// Both reads must finish before the editor can take input. Start the GET in the
// click task and use the contract once, without re-encoding the validated body.
async function readForOpen<T>(
  procedure: { route: Route; outputSchema?: Schema<unknown, T> },
  id: string, query: Record<string, string>, signal: AbortSignal,
) {
  const path = procedure.route.path!.replace("{threadId}", encodeURIComponent(id));
  const url = new URL(path, window.location.origin);
  url.search = new URLSearchParams(query).toString();
  const { data, response } = await requestBody(new Request(url, { headers: localHeaders, signal }), {}, {});
  const parsed = await procedure.outputSchema!["~standard"].validate(data);
  if (parsed.issues) throw new ApiClientError({ code: "Client:InvalidResponse",
    message: parsed.issues[0]?.message ?? "响应不符合契约" }, response.status);
  return parsed.value;
}

export function openThreadPage(id: string, limit: number, signal: AbortSignal) {
  return readForOpen(threadsContract.snapshot["~orpc"], id, { citationVersion: `${CITATION_VERSION}`, includeHistory: "true", runsLimit: String(limit) }, signal);
}

export function recheckThreadAccess(id: string, afterSeq: number, signal: AbortSignal) {
  return readForOpen(threadsContract.changes["~orpc"], id, { afterSeq: String(afterSeq), limit: "1" }, signal);
}

export const api: ContractRouterClient<typeof contract, RequestContext> = createORPCClient(new OpenAPILink<RequestContext>(contract, {
  url: () => window.location.origin,
  headers: localHeaders,
  fetch: async (request, init, options, path) => {
    // Keep the SSE response readable by OpenAPILink; the consumer validates each event.
    if (path.join(".") === "presets.configure") return fetch(request, init);
    const { data, response } = await requestBody(request, init, options.context);
    const schema = procedures.get(path.join("."))?.["~orpc"].outputSchema;
    const parsed = await schema?.["~standard"].validate(data);
    if (!parsed || parsed.issues) {
      throw new ApiClientError({ code: "Client:InvalidResponse", message: parsed?.issues?.[0]?.message ?? "缺少响应契约" }, response.status);
    }
    return new Response(JSON.stringify(parsed.value), { status: response.status, headers: response.headers });
  },
}));
export const apiQuery = createTanstackQueryUtils(api);
