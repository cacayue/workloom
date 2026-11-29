import {
  SERVER_NOTIFICATION_PARAMS,
  SERVER_REQUEST_PARAMS,
  type ClientNotificationMethod,
  type ClientNotificationParamsByMethod,
  type ClientRequestMethod,
  type ClientRequestParamsByMethod as GeneratedRequestParams,
  type ClientRequestResponsesByMethod,
  type ServerNotificationMethod,
  type ServerNotificationParamsByMethod,
  type ServerRequestMethod,
  type ServerRequestParamsByMethod,
  type ServerRequestResponsesByMethod,
} from "./_generated/meta.gen.ts";

// ============================================================================
// 1. 基础 JSON-RPC 信封与路由守卫
// 来源：T3 `_internal/shared.ts:6-18`、`protocol.ts:85-102`
// 注意：codex app-server 的 JSONL 帧不带 `"jsonrpc": "2.0"` 字段
// ============================================================================

// The generated schema omits this application-owned turn context.
export type ClientRequestParamsByMethod = Omit<GeneratedRequestParams, "turn/start"> & {
  readonly "turn/start": GeneratedRequestParams["turn/start"] & {
    readonly additionalContext?: Record<string, { readonly kind: "application"; readonly value: string }>;
  };
};

export type JsonRpcId = string | number | null;

export interface JsonRpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

export interface JsonRpcIncomingRequest {
  readonly id: JsonRpcId;
  readonly method: string;
  readonly params?: unknown;
}

export interface JsonRpcIncomingNotification {
  readonly method: string;
  readonly params?: unknown;
}

export interface JsonRpcIncomingResponse {
  readonly id: JsonRpcId;
  readonly result?: unknown;
  readonly error?: JsonRpcError;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isJsonRpcId(value: unknown): value is JsonRpcId {
  return (
    typeof value === "string" ||
    value === null ||
    (typeof value === "number" && Number.isInteger(value))
  );
}

export function isJsonRpcError(value: unknown): value is JsonRpcError {
  return isObject(value) && typeof value.code === "number" && typeof value.message === "string";
}

export function isIncomingRequest(value: unknown): value is JsonRpcIncomingRequest {
  return isObject(value) && isJsonRpcId(value.id) && typeof value.method === "string";
}

export function isIncomingNotification(value: unknown): value is JsonRpcIncomingNotification {
  return isObject(value) && typeof value.method === "string" && !("id" in value);
}

export function isIncomingResponse(value: unknown): value is JsonRpcIncomingResponse {
  if (!isObject(value) || !isJsonRpcId(value.id) || "method" in value) {
    return false;
  }
  return value.error === undefined || isJsonRpcError(value.error);
}

// ============================================================================
// 2. 从 `_generated/meta.gen.ts` 透传客户端/服务端 RPC 映射类型
// ============================================================================

export type {
  ClientNotificationMethod,
  ClientNotificationParamsByMethod,
  ClientRequestMethod,
  ClientRequestResponsesByMethod,
  ServerNotificationMethod,
  ServerNotificationParamsByMethod,
  ServerRequestMethod,
  ServerRequestParamsByMethod,
  ServerRequestResponsesByMethod,
};

// ============================================================================
// 3. 自动派生服务端请求 & 服务端通知判别联合（含未知分支兜底）
// ============================================================================

export type CodexKnownServerRequest = {
  readonly [M in ServerRequestMethod]: {
    readonly id: JsonRpcId;
    readonly method: M;
    readonly params: ServerRequestParamsByMethod[M];
  };
}[ServerRequestMethod];

export interface CodexUnknownServerRequest {
  readonly id: JsonRpcId;
  readonly method: string;
  readonly params: unknown;
  readonly unknown: true;
}

export type CodexServerRequest = CodexKnownServerRequest | CodexUnknownServerRequest;

export function toServerRequest(raw: JsonRpcIncomingRequest): CodexServerRequest {
  if (raw.method in SERVER_REQUEST_PARAMS && isObject(raw.params)) {
    return {
      id: raw.id,
      method: raw.method as ServerRequestMethod,
      params: raw.params,
    } as CodexKnownServerRequest;
  }
  return {
    id: raw.id,
    method: raw.method,
    params: raw.params,
    unknown: true,
  };
}

export type CodexKnownServerNotification = {
  readonly [M in ServerNotificationMethod]: {
    readonly method: M;
    readonly params: ServerNotificationParamsByMethod[M];
  };
}[ServerNotificationMethod];

export interface CodexUnknownServerNotification {
  readonly method: string;
  readonly params: unknown;
  readonly unknown: true;
}

export type CodexServerNotification =
  | CodexKnownServerNotification
  | CodexUnknownServerNotification;

export function isUnknownServerNotification(
  notification: CodexServerNotification,
): notification is CodexUnknownServerNotification {
  return "unknown" in notification && notification.unknown === true;
}

export function toServerNotification(raw: JsonRpcIncomingNotification): CodexServerNotification {
  if (raw.method in SERVER_NOTIFICATION_PARAMS && isObject(raw.params)) {
    return {
      method: raw.method as ServerNotificationMethod,
      params: raw.params,
    } as CodexKnownServerNotification;
  }
  return {
    method: raw.method,
    params: raw.params,
    unknown: true,
  };
}
