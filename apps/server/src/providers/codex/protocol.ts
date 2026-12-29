import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { CodexAppServerProtocolError } from "./errors.ts";
import {
  CLIENT_REQUEST_RESPONSES as responses,
  SERVER_NOTIFICATION_PARAMS as notifications,
  SERVER_REQUEST_PARAMS,
  type ClientNotificationMethod,
  type ClientNotificationParamsByMethod,
  type ClientRequestParamsByMethod as GeneratedRequestParams,
  type ServerRequestMethod,
  type ServerRequestParamsByMethod,
} from "./_generated/meta.gen.ts";

// ============================================================================
// 1. 基础 JSON-RPC 信封与路由守卫
// 来源：T3 `_internal/shared.ts:6-18`、`protocol.ts:85-102`
// 注意：codex app-server 的 JSONL 帧不带 `"jsonrpc": "2.0"` 字段
// ============================================================================

const windowSchema = Schema.Struct({
  usedPercent: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  windowDurationMins: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)))),
  resetsAt: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 8640000000000 })))),
});
const limits = Schema.Struct({
  limitId: Schema.optional(Schema.NullOr(Schema.String)),
  limitName: Schema.optional(Schema.NullOr(Schema.String)),
  primary: Schema.optional(Schema.NullOr(windowSchema)),
  secondary: Schema.optional(Schema.NullOr(windowSchema)),
});
const CLIENT_REQUEST_RESPONSES = {
  ...responses,
  "skills/list": Schema.Struct({
    data: Schema.Array(Schema.Struct({
      cwd: Schema.String,
      skills: Schema.Array(Schema.Struct({
        name: Schema.String, description: Schema.String, path: Schema.String,
        scope: Schema.String, enabled: Schema.Boolean,
      })),
      errors: Schema.Array(Schema.Struct({ message: Schema.String })),
    })),
  }),
  "config/read": Schema.Struct({
    config: Schema.Struct({ mcp_servers: Schema.optional(Schema.Record(Schema.String, Schema.Struct({}))) }),
  }),
  "mcpServerStatus/list": Schema.Struct({
    data: Schema.Array(Schema.Struct({ name: Schema.String, runtimeStatus: Schema.optional(Schema.NullOr(Schema.String)) })),
    nextCursor: Schema.NullOr(Schema.String),
  }),
  "account/rateLimits/read": Schema.Struct({
    rateLimits: limits,
    rateLimitsByLimitId: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, limits))),
  }),
};
const tokens = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const tokenCounters = {
  inputTokens: tokens, cachedInputTokens: tokens, outputTokens: tokens,
};
const SERVER_NOTIFICATION_PARAMS = {
  ...notifications,
  // Experimental plan deltas use the same thread/turn/item envelope and text delta.
  "item/plan/delta": notifications["item/agentMessage/delta"],
  "account/rateLimits/updated": Schema.Struct({ rateLimits: limits }),
  "thread/tokenUsage/updated": Schema.Struct({
    threadId: Schema.String, turnId: Schema.String,
    tokenUsage: Schema.Struct({
      last: Schema.Struct({ ...tokenCounters, totalTokens: Schema.optional(Schema.Unknown), reasoningOutputTokens: Schema.optional(Schema.Unknown) }),
      total: Schema.optional(Schema.Unknown),
      modelContextWindow: Schema.optional(Schema.Unknown),
    }),
  }),
};
type ClientRequestMethod = keyof typeof CLIENT_REQUEST_RESPONSES;
type ClientRequestResponsesByMethod = { [M in ClientRequestMethod]: (typeof CLIENT_REQUEST_RESPONSES)[M]["Type"] };
type ServerNotificationMethod = keyof typeof SERVER_NOTIFICATION_PARAMS;
type ServerNotificationParamsByMethod = { [M in ServerNotificationMethod]: (typeof SERVER_NOTIFICATION_PARAMS)[M]["Type"] };

// Generated turn/start omits experimental mode selection and application-owned context.
export type ClientRequestParamsByMethod = Omit<GeneratedRequestParams, "turn/start" | "thread/start"> & {
  readonly "skills/list": { cwds: string[]; forceReload: boolean };
  readonly "config/read": Record<string, never>;
  readonly "mcpServerStatus/list": { limit: number; threadId?: string; cursor?: string };
  readonly "thread/start": GeneratedRequestParams["thread/start"] & { readonly environments?: readonly never[] };
  readonly "account/rateLimits/read": Record<string, never>;
  readonly "turn/start": GeneratedRequestParams["turn/start"] & {
    readonly collaborationMode: NonNullable<ClientRequestResponsesByMethod["thread/resume"]["collaborationMode"]>;
    readonly additionalContext?: Record<string, { readonly kind: "application"; readonly value: string }>;
  };
};

export type JsonRpcId = string | number | null;

export interface JsonRpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

interface JsonRpcIncomingRequest {
  readonly id: JsonRpcId;
  readonly method: string;
  readonly params?: unknown;
}

interface JsonRpcIncomingNotification {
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

function isJsonRpcId(value: unknown): value is JsonRpcId {
  return (
    typeof value === "string" ||
    value === null ||
    (typeof value === "number" && Number.isInteger(value))
  );
}

function isJsonRpcError(value: unknown): value is JsonRpcError {
  return isObject(value) && typeof value.code === "number" && typeof value.message === "string";
}

export function isIncomingRequest(value: unknown): value is JsonRpcIncomingRequest {
  return isObject(value) && isJsonRpcId(value.id) && typeof value.method === "string";
}

export function isIncomingNotification(value: unknown): value is JsonRpcIncomingNotification {
  return isObject(value) && typeof value.method === "string" && !("id" in value);
}

// Protocol decision: a JSON-RPC response frame must carry exclusively one of `result`
// (own property, value !== undefined) or a valid `error` object. Frames omitting both
// (or carrying both) fail this guard and terminate the wire stream via `route-wire-message`
// rather than resolving a pending request with `undefined`.
export function isIncomingResponse(value: unknown): value is JsonRpcIncomingResponse {
  if (!isObject(value) || !isJsonRpcId(value.id) || "method" in value) {
    return false;
  }
  const hasResult = Object.hasOwn(value, "result") && value.result !== undefined;
  const hasError = Object.hasOwn(value, "error") && value.error !== undefined;
  if (hasResult === hasError) {
    return false;
  }
  return !hasError || isJsonRpcError(value.error);
}

// ============================================================================
// 2. 从 `_generated/meta.gen.ts` 透传客户端/服务端 RPC 映射类型
// ============================================================================

export type {
  ClientNotificationMethod,
  ClientNotificationParamsByMethod,
  ClientRequestMethod,
  ClientRequestResponsesByMethod,
};

// ============================================================================
// 3. 自动派生服务端请求 & 服务端通知判别联合（含未知分支兜底）
// ============================================================================

type CodexKnownServerRequest = {
  readonly [M in ServerRequestMethod]: {
    readonly id: JsonRpcId;
    readonly method: M;
    readonly params: ServerRequestParamsByMethod[M];
  };
}[ServerRequestMethod];

interface CodexUnknownServerRequest {
  readonly id: JsonRpcId;
  readonly method: string;
  readonly params: unknown;
  readonly unknown: true;
}

export type CodexServerRequest = CodexKnownServerRequest | CodexUnknownServerRequest;

type CodexKnownServerNotification = {
  readonly [M in ServerNotificationMethod]: {
    readonly method: M;
    readonly params: ServerNotificationParamsByMethod[M];
  };
}[ServerNotificationMethod];

interface CodexUnknownServerNotification {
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

// ============================================================================
// 4. 已知方法载荷运行时解码（复用 `_generated/meta.gen.ts` 方法表）
// ============================================================================

const decodePayloadWithSchema = (
  schema: Schema.Top,
  raw: unknown,
  context: {
    readonly operation:
      | "decode-response-payload"
      | "decode-request-payload"
      | "decode-notification-payload";
    readonly method: string;
    readonly requestId?: string;
  },
): Effect.Effect<unknown, CodexAppServerProtocolError> =>
  Schema.decodeUnknownEffect(schema as Schema.Codec<unknown, unknown>)(raw).pipe(
    Effect.mapError(
      (cause) =>
        new CodexAppServerProtocolError({
          operation: context.operation,
          method: context.method,
          ...(context.requestId === undefined ? {} : { requestId: context.requestId }),
          cause,
        }),
    ),
  );

export function decodeClientRequestResponse<M extends ClientRequestMethod>(
  method: M,
  raw: unknown,
  requestId?: string,
): Effect.Effect<ClientRequestResponsesByMethod[M], CodexAppServerProtocolError> {
  return decodePayloadWithSchema(CLIENT_REQUEST_RESPONSES[method], raw, {
    operation: "decode-response-payload",
    method,
    ...(requestId === undefined ? {} : { requestId }),
  }) as Effect.Effect<ClientRequestResponsesByMethod[M], CodexAppServerProtocolError>;
}

export function decodeServerRequest(
  raw: JsonRpcIncomingRequest,
): Effect.Effect<CodexServerRequest, CodexAppServerProtocolError> {
  if (!Object.hasOwn(SERVER_REQUEST_PARAMS, raw.method)) {
    return Effect.succeed({
      id: raw.id,
      method: raw.method,
      params: raw.params,
      unknown: true,
    });
  }
  const method = raw.method as ServerRequestMethod;
  return decodePayloadWithSchema(SERVER_REQUEST_PARAMS[method], raw.params, {
    operation: "decode-request-payload",
    method,
    requestId: String(raw.id),
  }).pipe(
    Effect.map(
      (params) =>
        ({
          id: raw.id,
          method,
          params,
        }) as CodexKnownServerRequest,
    ),
  );
}

export function decodeServerNotification(
  raw: JsonRpcIncomingNotification,
): Effect.Effect<CodexServerNotification, CodexAppServerProtocolError> {
  if (!Object.hasOwn(SERVER_NOTIFICATION_PARAMS, raw.method)) {
    return Effect.succeed({
      method: raw.method,
      params: raw.params,
      unknown: true,
    });
  }
  const method = raw.method as ServerNotificationMethod;
  return decodePayloadWithSchema(SERVER_NOTIFICATION_PARAMS[method], raw.params, {
    operation: "decode-notification-payload",
    method,
  }).pipe(
    Effect.map(
      (params) =>
        ({
          method,
          params,
        }) as CodexKnownServerNotification,
    ),
  );
}
