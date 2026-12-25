import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { requestStarted, type SendContext } from "./send-measurement";
import { settingsContract, filesystemContract, healthContract, presetsContract, projectsContract, providersContract, runDetailsContract, usageContract, threadsContract, errorEnvelopeSchema, type ErrorInfo } from "@workloom/contracts";

export class ApiClientError extends Error {
  readonly errorInfo: ErrorInfo;
  readonly status: number | undefined;

  constructor(info: ErrorInfo, status?: number) {
    super(info.message);
    this.name = "ApiClientError";
    this.errorInfo = info;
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

export const api: ContractRouterClient<typeof contract, RequestContext> = createORPCClient(new OpenAPILink<RequestContext>(contract, {
  url: () => window.location.origin,
  headers: { "X-Workloom-Local": "1" },
  fetch: async (request, init, options, path) => {
    let response: Response;
    let body: string;
    const finish = requestStarted(request, options.context);
    let finishProjectList: (() => void) | undefined;
    try {
      const pending = fetch(request, init);
      finishProjectList = options.context.projectListStarted?.();
      response = await pending;
      body = await response.text();
    } catch (error) {
      finish?.("network_failure");
      if (isAbort(error)) throw error;
      throw new ApiClientError({ code: "Client:NetworkError", message: error instanceof Error ? error.message : "网络请求失败" });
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
    const schema = procedures.get(path.join("."))?.["~orpc"].outputSchema;
    const parsed = await schema?.["~standard"].validate(data);
    if (!parsed || parsed.issues) {
      throw new ApiClientError({ code: "Client:InvalidResponse", message: parsed?.issues?.[0]?.message ?? "缺少响应契约" }, response.status);
    }
    return new Response(JSON.stringify(parsed.value), { status: response.status, headers: response.headers });
  },
}));
export const apiQuery = createTanstackQueryUtils(api);
