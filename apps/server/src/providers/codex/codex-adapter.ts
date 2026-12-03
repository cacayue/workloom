import { normalizeToolCall } from "@workloom/provider-core";
import type {
  CodexSettings,
  ErrorInfo,
  IsoDateTime,
  ProviderApprovalDecision,
  ProviderCapabilities,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  ProviderUserInputAnswers,
  RuntimeMode,
  RuntimeRequest,
  RuntimeRequestId,
} from "@workloom/contracts";
import {
  selectionReasoningEffort,
  ProviderSessionError,
  type HostInstructionBlock,
  type ProviderAdapter,
  type ProviderEnsureThreadInput,
  type ProviderInterruptInput,
  type ProviderOpenSessionInput,
  type ProviderReadThreadSnapshotInput,
  type ProviderResumeThreadInput,
  type ProviderRuntimeRequestResponseInput,
  type ProviderSessionEvent,
  type ProviderSessionEventSubscription,
  type ProviderSessionReasoning,
  type ProviderSessionMessage,
  type ProviderSessionRuntime,
  type ProviderSessionToolCall,
  type ProviderThreadSnapshot,
  type ProviderTurnInput,
  type ProviderTurnRef,
  type ProviderTurnTerminalOutcome,
} from "@workloom/provider-core";
import type * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import { ChildProcessSpawner } from "effect/process";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { randomUUID } from "node:crypto";

import { makeCodexAppServerClient, type CodexAppServerClient } from "./app-server-client.ts";
import { buildCodexClientOptions, initializeCodexClient } from "./_internal/launch.ts";
import type { CodexAppServerError } from "./errors.ts";
import {
  isUnknownServerNotification,
  type ClientRequestResponsesByMethod,
  type CodexServerNotification,
  type CodexServerRequest,
  type JsonRpcId,
} from "./protocol.ts";

export interface CreateCodexAdapterOptions {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind?: ProviderDriverKind;
  readonly settings: CodexSettings;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly spawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
  readonly clientInfo?: {
    readonly name: string;
    readonly title?: string;
    readonly version: string;
  };
}

export const CODEX_CAPABILITIES: ProviderCapabilities = {
  supportsResume: true,
  supportsInterrupt: true,
  supportsSteer: true,
  supportsRollback: false,
  supportsFork: false,
  supportsModelSelection: true,
  supportsUnload: false,
  supportsEventSubscription: true,
  supportedRuntimeModes: [
    "read-only",
    "approval-required",
    "auto",
    "full-access",
  ],
};

const MAX_TERMINATED_TURN_IDS = 1024;
// Codex silently truncates each additionalContext entry over 1,000 tokens (UTF-8 bytes / 4).
const CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES = 4_000;

function splitUtf8Chunks(text: string, maxBytes: number): readonly string[] {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) {
    return [text];
  }
  const chunks: Array<string> = [];
  let start = 0;
  let chunkBytes = 0;
  for (let i = 0; i < text.length; ) {
    const codePoint = text.codePointAt(i)!;
    const charLen = codePoint > 0xffff ? 2 : 1;
    const charBytes =
      codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
    if (chunkBytes + charBytes > maxBytes && i > start) {
      chunks.push(text.slice(start, i));
      start = i;
      chunkBytes = 0;
    }
    chunkBytes += charBytes;
    i += charLen;
  }
  if (start < text.length) {
    chunks.push(text.slice(start));
  }
  return chunks;
}

function buildAdditionalContext(
  blocks: readonly HostInstructionBlock[],
): Record<string, { readonly kind: "application"; readonly value: string }> | undefined {
  if (blocks.length === 0) {
    return undefined;
  }
  const entries: Record<string, { readonly kind: "application"; readonly value: string }> = {};
  for (const block of blocks) {
    const chunks = splitUtf8Chunks(block.text, CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES);
    if (chunks.length === 1) {
      entries[block.key] = { kind: "application", value: chunks[0]! };
      continue;
    }
    // Number keys with zero-padding because Codex emits additionalContext entries in key order.
    const padWidth = Math.max(2, String(chunks.length).length);
    for (let index = 0; index < chunks.length; index += 1) {
      const key = `${block.key}_${String(index + 1).padStart(padWidth, "0")}`;
      entries[key] = { kind: "application", value: chunks[index]! };
    }
  }
  return entries;
}

interface CodexExecutionPolicy {
  readonly approvalPolicy: "untrusted" | "on-request" | "never";
  readonly sandbox: "read-only" | "workspace-write" | "danger-full-access";
  readonly sandboxPolicy:
    | { readonly type: "readOnly" }
    | { readonly type: "workspaceWrite" }
    | { readonly type: "dangerFullAccess" };
}

type SupportedServerRequestMethod =
  | "item/commandExecution/requestApproval"
  | "item/fileChange/requestApproval"
  | "item/tool/requestUserInput";

interface PendingServerRequest {
  readonly rpcId: JsonRpcId;
  readonly method: SupportedServerRequestMethod;
  readonly providerThreadId: ProviderThreadId;
  readonly providerTurnId: ProviderTurnId;
  readonly request: RuntimeRequest & { readonly status: "pending" };
  readonly turnRef?: ProviderTurnRef;
}

function nowIso(): IsoDateTime {
  return new Date().toISOString();
}

function toProviderSessionError(
  error: CodexAppServerError,
  fallbackCode = "codex.session_error",
): ProviderSessionError {
  switch (error._tag) {
    case "CodexAppServerSpawnError":
      return new ProviderSessionError({
        code: "codex.spawn_failed",
        message: error.message,
        cause: error,
      });
    case "CodexAppServerProcessExitedError":
      return new ProviderSessionError({
        code: "codex.process_exited",
        message: error.message,
        cause: error,
      });
    case "CodexAppServerProtocolError":
      return new ProviderSessionError({
        code: `codex.protocol.${error.operation}`,
        message: error.message,
        cause: error,
      });
    case "CodexAppServerRequestError":
      return new ProviderSessionError({
        code: error.method === "turn/steer" ? "codex.steer_rejected" : `codex.rpc.${error.code}`,
        ...(error.method === "turn/interrupt" ? { interruptRejected: true as const } : {}),
        ...(error.method === "turn/start" ? { dispatchDecision: "rejected" as const } : {}),
        message: error.message,
        cause: error,
      });
    default:
      return new ProviderSessionError({
        code: fallbackCode,
        message: String(error),
        cause: error,
      });
  }
}

function mapRuntimeModeToCodexPolicy(mode: RuntimeMode): CodexExecutionPolicy {
  switch (mode) {
    case "read-only":
      return { approvalPolicy: "never", sandbox: "read-only", sandboxPolicy: { type: "readOnly" } };
    case "approval-required":
      return {
        approvalPolicy: "untrusted",
        sandbox: "read-only",
        sandboxPolicy: { type: "readOnly" },
      };
    case "auto-accept-edits":
    case "auto":
      return {
        approvalPolicy: "on-request",
        sandbox: "workspace-write",
        sandboxPolicy: { type: "workspaceWrite" },
      };
    case "full-access":
      return {
        approvalPolicy: "never",
        sandbox: "danger-full-access",
        sandboxPolicy: { type: "dangerFullAccess" },
      };
  }
}

function mapApprovalDecision(
  decision: ProviderApprovalDecision,
): "accept" | "acceptForSession" | "decline" | "cancel" {
  switch (decision) {
    case "accept":
      return "accept";
    case "acceptForSession":
    case "acceptAlways":
      return "acceptForSession";
    case "decline":
      return "decline";
    case "cancel":
      return "cancel";
  }
}

function mapToolRequestUserInputAnswers(
  answers: ProviderUserInputAnswers,
): Record<string, { readonly answers: readonly string[] }> {
  const mapped: Record<string, { readonly answers: readonly string[] }> = {};
  for (const [questionId, value] of Object.entries(answers)) {
    mapped[questionId] = { answers: typeof value === "string" ? [value] : value.filter(answer => answer.trim()) };
  }
  return mapped;
}

function mapTurnErrorToErrorInfo(
  error: { readonly message: string; readonly codexErrorInfo?: unknown } | null | undefined,
): ErrorInfo {
  if (error === null || error === undefined) {
    return { message: "Codex turn failed." };
  }
  const code = typeof error.codexErrorInfo === "string" ? error.codexErrorInfo : undefined;
  return {
    message: error.message,
    ...(code === undefined ? {} : { code }),
  };
}

function mapCodexTurnTerminalOutcome(turn: {
  readonly status: "completed" | "interrupted" | "failed" | "inProgress";
  readonly error?: { readonly message: string; readonly codexErrorInfo?: unknown } | null;
}): ProviderTurnTerminalOutcome | null {
  switch (turn.status) {
    case "completed":
      return { status: "completed" };
    case "interrupted":
      return { status: "interrupted" };
    case "failed":
      return {
        status: "failed",
        error: mapTurnErrorToErrorInfo(turn.error),
      };
    case "inProgress":
      return null;
  }
}

type NativeToolItem = ClientRequestResponsesByMethod["thread/read"]["thread"]["turns"][number]["items"][number];

function mapItemToToolCall(item: NativeToolItem, providerTurnId: ProviderTurnId, phase: "running" | "completed", history = false): ProviderSessionToolCall | null {
  const status = !("status" in item) ? phase : item.status === "completed" ? "completed"
    : item.status === "failed" || item.status === "declined" ? "failed" : "running";
  const name = item.type === "commandExecution" ? item.command : "tool" in item ? item.tool : item.type;
  const call = { toolCallId: item.id, providerTurnId, name, status } as const;
  switch (item.type) {
    case "commandExecution":
      // Older transcript items contain only name and lifecycle, without execution metadata.
      if (history && !("cwd" in item || "commandActions" in item || "aggregatedOutput" in item || "exitCode" in item)) return call;
      return normalizeToolCall(item.type, call, item.command, { command: item.command,
        ...(item.aggregatedOutput != null && { output: item.aggregatedOutput }), ...(item.exitCode != null && { exitCode: item.exitCode }) });
    case "fileChange": {
      if (!item.changes?.length) return history ? call : normalizeToolCall(item.type, call, "文件");
      const diff = item.changes.map(change => change.diff).join("\n");
      return normalizeToolCall(item.type, call, item.changes.map(change => change.path).join("、"), {
        diff, additions: (diff.match(/^\+(?!\+\+ )/gm) ?? []).length, deletions: (diff.match(/^-(?!-- )/gm) ?? []).length,
      });
    }
    case "mcpToolCall":
      return normalizeToolCall(item.type, call, [item.server, item.tool].filter(Boolean).join("/"), {
        ...(item.arguments !== undefined && { inputSummary: JSON.stringify(item.arguments) }),
        ...(item.result != null && { output: JSON.stringify(item.result) }),
      });
    case "webSearch": return normalizeToolCall(item.type, call, item.query);
    case "dynamicToolCall":
    case "collabAgentToolCall": return normalizeToolCall(item.type, call, item.tool);
    default: return null;
  }
}

function toRuntimeRequestEventScope(
  turnRef: ProviderTurnRef | undefined,
): { readonly scope: "session" } | ({ readonly scope: "turn" } & ProviderTurnRef) {
  return turnRef === undefined
    ? { scope: "session" }
    : { scope: "turn", ...turnRef };
}

function mapServerRequestToRuntimeRequest(
  serverReq: Exclude<CodexServerRequest, { readonly unknown: true }>,
  providerSessionId: ProviderSessionId,
): Omit<PendingServerRequest, "turnRef"> | null {
  const requestId: RuntimeRequestId = String(serverReq.id);

  switch (serverReq.method) {
    case "item/commandExecution/requestApproval":
      return {
        rpcId: serverReq.id,
        method: serverReq.method,
        providerThreadId: serverReq.params.threadId,
        providerTurnId: serverReq.params.turnId,
        request: {
          id: requestId,
          providerSessionId,
          providerTurnId: serverReq.params.turnId,
          status: "pending",
          kind: "approval",
          prompt:
            serverReq.params.command ??
            serverReq.params.reason ??
            "Approve command execution?",
          allowedDecisions: ["accept", "acceptForSession", "decline", "cancel"],
        },
      };
    case "item/fileChange/requestApproval":
      return {
        rpcId: serverReq.id,
        method: serverReq.method,
        providerThreadId: serverReq.params.threadId,
        providerTurnId: serverReq.params.turnId,
        request: {
          id: requestId,
          providerSessionId,
          providerTurnId: serverReq.params.turnId,
          status: "pending",
          kind: "approval",
          prompt:
            serverReq.params.reason ??
            (serverReq.params.grantRoot
              ? `Approve file change under ${serverReq.params.grantRoot}?`
              : "Approve file changes?"),
          allowedDecisions: ["accept", "acceptForSession", "decline", "cancel"],
        },
      };
    case "item/tool/requestUserInput":
      return {
        rpcId: serverReq.id,
        method: serverReq.method,
        providerThreadId: serverReq.params.threadId,
        providerTurnId: serverReq.params.turnId,
        request: {
          id: requestId,
          providerSessionId,
          providerTurnId: serverReq.params.turnId,
          status: "pending",
          kind: "user_input",
          questions: serverReq.params.questions.map((question) => ({
            id: question.id,
            prompt: question.question,
            ...(question.header.trim() && { header: question.header }),
            ...(question.options?.length ? { options: question.options.map(({ label, description }) => ({
              id: label, label, ...(description.trim() && { description }),
            })) } : {}),
            ...(question.isOther && { allowCustomInput: true }),
            ...(question.isSecret && { isSecret: true }),
          })),
        },
      };
    default:
      return null;
  }
}

function buildRuntimeRequestResponsePayload(
  entry: PendingServerRequest,
  input: ProviderRuntimeRequestResponseInput,
): Record<string, unknown> | ProviderSessionError {
  if (input.kind === "approval") {
    if (
      entry.method !== "item/fileChange/requestApproval" &&
      entry.method !== "item/commandExecution/requestApproval"
    ) {
      return new ProviderSessionError({
        code: "codex.request_kind_mismatch",
        message: `Runtime request '${input.requestId}' expects user_input, not approval`,
      });
    }
    return { decision: mapApprovalDecision(input.decision) };
  }

  if (entry.method !== "item/tool/requestUserInput") {
    return new ProviderSessionError({
      code: "codex.request_kind_mismatch",
      message: `Runtime request '${input.requestId}' expects approval, not user_input`,
    });
  }
  return { answers: mapToolRequestUserInputAnswers(input.answers) };
}

type ReasoningParts = { summary?: readonly string[]; content?: readonly string[] };
function reasoningText(parts: ReasoningParts) {
  return [...(parts.summary ?? []), ...(parts.content ?? [])].filter(Boolean).join("\n\n");
}

function mapThreadSnapshot(
  input: ProviderReadThreadSnapshotInput,
  thread: ClientRequestResponsesByMethod["thread/read"]["thread"],
  pendingRequests: readonly (RuntimeRequest & { readonly status: "pending" })[],
): ProviderThreadSnapshot {
  const reasonings: ProviderSessionReasoning[] = [];
  const messages: Array<ProviderSessionMessage> = [];
  const toolCalls: Array<ProviderSessionToolCall> = [];

  for (const turn of thread.turns) {
    for (const item of turn.items) {
      if (item.type === "reasoning") reasonings.push({ reasoningId: item.id, providerTurnId: turn.id, text: reasoningText(item), streaming: turn.status === "inProgress" });
      if (item.type === "userMessage") {
        const text = item.content
          .map((part) => (part.type === "text" ? part.text : ""))
          .join("");
        messages.push({
          messageId: item.id,
          providerTurnId: turn.id,
          role: "user",
          text,
        });
        continue;
      }
      if (item.type === "agentMessage") {
        messages.push({
          messageId: item.id,
          providerTurnId: turn.id,
          role: "assistant",
          text: item.text,
        });
        continue;
      }
      const toolCall = mapItemToToolCall(item, turn.id, turn.status === "inProgress" ? "running" : "completed", true);
      if (toolCall !== null) {
        toolCalls.push(toolCall);
      }
    }
  }

  const lastTurn = thread.turns.at(-1);
  let latestTurn: ProviderThreadSnapshot["latestTurn"] = null;
  if (lastTurn !== undefined) {
    const outcome = mapCodexTurnTerminalOutcome(lastTurn);
    latestTurn =
      outcome === null
        ? { providerTurnId: lastTurn.id, status: "running" }
        : { providerTurnId: lastTurn.id, ...outcome };
  }

  return {
    threadId: input.threadId,
    providerThreadId: input.providerThreadId,
    capturedAt: nowIso(),
    title: thread.name ?? null,
    ...(reasonings.length ? { reasonings } : {}),
    latestTurn,
    messages,
    toolCalls,
    pendingRequests,
  };
}

interface SessionEvents {
  readonly subscribe: () => Effect.Effect<
    ProviderSessionEventSubscription,
    ProviderSessionError,
    Scope.Scope
  >;
  readonly publish: (event: ProviderSessionEvent) => Effect.Effect<void>;
  readonly close: () => Effect.Effect<void>;
  readonly fail: (error: ProviderSessionError) => Effect.Effect<void>;
}

const makeSessionEvents = (
  providerSessionId: ProviderSessionId,
): Effect.Effect<SessionEvents> =>
  Effect.sync(() => {
    type EventQueue = Queue.Queue<
      ProviderSessionEvent,
      ProviderSessionError | Cause.Done<void>
    >;
    let readyEvent:
      | Extract<ProviderSessionEvent, { readonly type: "session.updated" }>
      | undefined;
    const notices = new Map<string, Extract<ProviderSessionEvent, { type: "session.notice" }>>();
    const subscribers = new Set<EventQueue>();
    let state: "open" | "closing" | "failed" = "open";
    let terminalError: ProviderSessionError | undefined;

    const publish: SessionEvents["publish"] = (event) =>
      Effect.suspend(() => {
        if (state !== "open") {
          return Effect.void;
        }
        if (event.type === "session.updated" && event.status === "ready") {
          readyEvent = event;
        } else if (event.type === "session.notice") {
          notices.set(event.notice.noticeId, event);
        }
        if (subscribers.size === 0) {
          return Effect.void;
        }
        return Effect.forEach(
          [...subscribers],
          (queue) => Queue.offer(queue, event).pipe(Effect.ignore),
          { discard: true },
        );
      });

    const close: SessionEvents["close"] = () =>
      Effect.suspend(() => {
        if (state !== "open") {
          return Effect.void;
        }
        state = "closing";
        const targets = [...subscribers];
        subscribers.clear();
        const closingEvent: ProviderSessionEvent = {
          type: "session.updated",
          providerSessionId,
          at: nowIso(),
          status: "closing",
        };
        return Effect.forEach(
          targets,
          (queue) =>
            Queue.offer(queue, closingEvent).pipe(
              Effect.andThen(Queue.end(queue)),
              Effect.ignore,
            ),
          { discard: true },
        );
      });

    const fail: SessionEvents["fail"] = (error) =>
      Effect.suspend(() => {
        if (state !== "open") {
          return Effect.void;
        }
        state = "failed";
        terminalError = error;
        const targets = [...subscribers];
        subscribers.clear();
        return Effect.forEach(
          targets,
          (queue) => Queue.fail(queue, error).pipe(Effect.ignore),
          { discard: true },
        );
      });

    const subscribe: SessionEvents["subscribe"] = () =>
      Effect.acquireRelease(
        Effect.gen(function* () {
          const queue = yield* Queue.unbounded<
            ProviderSessionEvent,
            ProviderSessionError | Cause.Done<void>
          >();
          if (state === "failed" && terminalError !== undefined) {
            yield* Queue.fail(queue, terminalError).pipe(Effect.ignore);
            return queue;
          }
          if (state !== "open") {
            yield* Queue.end(queue).pipe(Effect.ignore);
            return queue;
          }
          subscribers.add(queue);
          const startupEvents: Array<ProviderSessionEvent> = [
            ...(readyEvent === undefined ? [] : [readyEvent]),
            ...notices.values(),
          ];
          if (startupEvents.length > 0) {
            yield* Queue.offerAll(queue, startupEvents);
          }
          return queue;
        }),
        (queue) =>
          Effect.sync(() => {
            subscribers.delete(queue);
          }).pipe(Effect.andThen(Queue.end(queue).pipe(Effect.ignore))),
      ).pipe(
        Effect.map(
          (queue): ProviderSessionEventSubscription => ({
            events: Stream.fromQueue(queue),
          }),
        ),
      );

    return {
      subscribe,
      publish,
      close,
      fail,
    };
  });

interface TurnStartTicket {
  readonly token: symbol;
  readonly context: Omit<ProviderTurnRef, "providerTurnId">;
}

interface TurnRegistry {
  readonly beginStart: (
    context: Omit<ProviderTurnRef, "providerTurnId">,
  ) => Effect.Effect<TurnStartTicket, ProviderSessionError>;
  readonly completeStart: (
    ticket: TurnStartTicket,
    providerTurnId: ProviderTurnId,
  ) => Effect.Effect<void>;
  readonly cancelStart: (ticket: TurnStartTicket) => Effect.Effect<void>;
  readonly resolve: (
    providerThreadId: ProviderThreadId,
    providerTurnId: ProviderTurnId,
  ) => Effect.Effect<ProviderTurnRef | undefined>;
  readonly finish: (
    providerThreadId: ProviderThreadId,
    providerTurnId: ProviderTurnId,
  ) => Effect.Effect<ProviderTurnRef | undefined>;
}

const makeTurnRegistry = (): TurnRegistry => {
  const turnsById = new Map<ProviderTurnId, ProviderTurnRef>();
  const pendingByThreadId = new Map<ProviderThreadId, TurnStartTicket>();
  // Bounded memory of finished turnIds prevents late turn/start RPC responses or duplicate terminal notifications from reactivating a turn.
  const terminatedTurnIds = new Set<ProviderTurnId>();

  const markTerminated = (providerTurnId: ProviderTurnId): void => {
    if (terminatedTurnIds.has(providerTurnId)) {
      return;
    }
    terminatedTurnIds.add(providerTurnId);
    if (terminatedTurnIds.size > MAX_TERMINATED_TURN_IDS) {
      const oldest = terminatedTurnIds.values().next().value;
      if (oldest !== undefined) {
        terminatedTurnIds.delete(oldest);
      }
    }
  };

  const resolveSync = (
    providerThreadId: ProviderThreadId,
    providerTurnId: ProviderTurnId,
  ): ProviderTurnRef | undefined => {
    if (terminatedTurnIds.has(providerTurnId)) {
      return undefined;
    }
    const existing = turnsById.get(providerTurnId);
    if (existing !== undefined) {
      return existing;
    }
    const pending = pendingByThreadId.get(providerThreadId);
    if (pending === undefined) {
      return undefined;
    }
    const resolved: ProviderTurnRef = {
      ...pending.context,
      providerTurnId,
    };
    turnsById.set(providerTurnId, resolved);
    return resolved;
  };

  const beginStart: TurnRegistry["beginStart"] = (context) =>
    Effect.suspend(() => {
      if (pendingByThreadId.has(context.providerThreadId)) {
        return Effect.fail(
          new ProviderSessionError({
            code: "codex.turn_start_conflict",
            dispatchDecision: "notSent",
            message: `A turn/start request is already in flight for provider thread '${context.providerThreadId}'`,
          }),
        );
      }
      const ticket: TurnStartTicket = {
        token: Symbol("turn-start"),
        context,
      };
      pendingByThreadId.set(context.providerThreadId, ticket);
      return Effect.succeed(ticket);
    });

  const completeStart: TurnRegistry["completeStart"] = (ticket, providerTurnId) =>
    Effect.sync(() => {
      const current = pendingByThreadId.get(ticket.context.providerThreadId);
      if (current?.token === ticket.token) {
        pendingByThreadId.delete(ticket.context.providerThreadId);
      }
      if (terminatedTurnIds.has(providerTurnId) || turnsById.has(providerTurnId)) {
        return;
      }
      turnsById.set(providerTurnId, {
        ...ticket.context,
        providerTurnId,
      });
    });

  const cancelStart: TurnRegistry["cancelStart"] = (ticket) =>
    Effect.sync(() => {
      const current = pendingByThreadId.get(ticket.context.providerThreadId);
      if (current?.token === ticket.token) {
        pendingByThreadId.delete(ticket.context.providerThreadId);
      }
    });

  const resolve: TurnRegistry["resolve"] = (providerThreadId, providerTurnId) =>
    Effect.sync(() => resolveSync(providerThreadId, providerTurnId));

  const finish: TurnRegistry["finish"] = (providerThreadId, providerTurnId) =>
    Effect.sync(() => {
      const resolved = resolveSync(providerThreadId, providerTurnId);
      if (resolved === undefined) {
        return undefined;
      }
      turnsById.delete(providerTurnId);
      markTerminated(providerTurnId);
      return resolved;
    });

  return {
    beginStart,
    completeStart,
    cancelStart,
    resolve,
    finish,
  };
};

interface RuntimeRequests {
  readonly handleServerRequest: (serverReq: CodexServerRequest) => Effect.Effect<void>;
  readonly resolveRemote: (requestId: RuntimeRequestId) => Effect.Effect<void>;
  readonly respond: (
    input: ProviderRuntimeRequestResponseInput,
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly listForThread: (
    providerThreadId: ProviderThreadId,
  ) => Effect.Effect<readonly (RuntimeRequest & { readonly status: "pending" })[]>;
}

const makeRuntimeRequests = (options: {
  readonly providerSessionId: ProviderSessionId;
  readonly client: CodexAppServerClient;
  readonly turnRegistry: TurnRegistry;
  readonly events: SessionEvents;
}): RuntimeRequests => {
  const pendingRequests = new Map<RuntimeRequestId, PendingServerRequest>();
  const inFlightResponses = new Set<RuntimeRequestId>();

  const takePending = (requestId: RuntimeRequestId): PendingServerRequest | undefined => {
    const entry = pendingRequests.get(requestId);
    if (entry === undefined) {
      return undefined;
    }
    pendingRequests.delete(requestId);
    return entry;
  };

  const publishResolved = (entry: PendingServerRequest): Effect.Effect<void> =>
    options.events.publish({
      type: "runtime_request.updated",
      providerSessionId: options.providerSessionId,
      at: nowIso(),
      request: {
        ...entry.request,
        status: "resolved",
      },
      ...toRuntimeRequestEventScope(entry.turnRef),
    });

  const handleServerRequest: RuntimeRequests["handleServerRequest"] = (serverReq) => {
    if ("unknown" in serverReq) {
      return options.client
        .respondError(serverReq.id, {
          code: -32601,
          message: `Method not found: ${serverReq.method}`,
        })
        .pipe(Effect.ignore);
    }

    const mapped = mapServerRequestToRuntimeRequest(serverReq, options.providerSessionId);
    if (mapped === null) {
      return options.client
        .respondError(serverReq.id, {
          code: -32601,
          message: `Unsupported server request: ${serverReq.method}`,
        })
        .pipe(Effect.ignore);
    }

    return Effect.gen(function* () {
      const turnRef = yield* options.turnRegistry.resolve(
        mapped.providerThreadId,
        mapped.providerTurnId,
      );
      const entry: PendingServerRequest = {
        ...mapped,
        ...(turnRef === undefined ? {} : { turnRef }),
      };
      pendingRequests.set(entry.request.id, entry);
      yield* options.events.publish({
        type: "runtime_request.updated",
        providerSessionId: options.providerSessionId,
        at: nowIso(),
        request: entry.request,
        ...toRuntimeRequestEventScope(turnRef),
      });
    });
  };

  const resolveRemote: RuntimeRequests["resolveRemote"] = (requestId) =>
    Effect.suspend(() => {
      const entry = takePending(requestId);
      return entry === undefined ? Effect.void : publishResolved(entry);
    });

  const respond: RuntimeRequests["respond"] = (input) =>
    Effect.gen(function* () {
      const entry = pendingRequests.get(input.requestId);
      if (entry === undefined) {
        return yield* Effect.fail(
          new ProviderSessionError({
            code: "codex.request_not_found",
            message: `Pending runtime request '${input.requestId}' was not found`,
          }),
        );
      }
      if (inFlightResponses.has(input.requestId)) {
        return yield* Effect.fail(
          new ProviderSessionError({
            code: "codex.request_already_resolving",
            message: `Runtime request '${input.requestId}' already has a response in flight`,
          }),
        );
      }

      const payload = buildRuntimeRequestResponsePayload(entry, input);
      if (payload instanceof ProviderSessionError) {
        return yield* Effect.fail(payload);
      }

      inFlightResponses.add(input.requestId);
      const resolvedEntry = yield* options.client.respond(entry.rpcId, payload).pipe(
        Effect.mapError((error) => toProviderSessionError(error)),
        Effect.map(() => takePending(input.requestId)),
        Effect.ensuring(
          Effect.sync(() => {
            inFlightResponses.delete(input.requestId);
          }),
        ),
      );

      if (resolvedEntry !== undefined) {
        yield* publishResolved(resolvedEntry);
      }
    });

  const listForThread: RuntimeRequests["listForThread"] = (providerThreadId) =>
    Effect.sync(() =>
      [...pendingRequests.values()]
        .filter((entry) => entry.providerThreadId === providerThreadId)
        .map((entry) => entry.request),
    );

  return {
    handleServerRequest,
    resolveRemote,
    respond,
    listForThread,
  };
};

const makeNotificationHandler = (options: {
  readonly providerSessionId: ProviderSessionId;
  readonly turnRegistry: TurnRegistry;
  readonly runtimeRequests: RuntimeRequests;
  readonly events: SessionEvents;
}) => {
  const reasoningByTurn = new Map<string, Map<string, { summary: string[]; content: string[] }>>();
  const agentMessagesByTurnId = new Map<ProviderTurnId, Map<string, string>>();

  const appendAgentMessageDelta = (
    providerTurnId: ProviderTurnId,
    itemId: string,
    delta: string,
  ): string => {
    let byItemId = agentMessagesByTurnId.get(providerTurnId);
    if (byItemId === undefined) {
      byItemId = new Map<string, string>();
      agentMessagesByTurnId.set(providerTurnId, byItemId);
    }
    const nextText = `${byItemId.get(itemId) ?? ""}${delta}`;
    byItemId.set(itemId, nextText);
    return nextText;
  };

  const setAgentMessageText = (
    providerTurnId: ProviderTurnId,
    itemId: string,
    text: string,
  ): void => {
    let byItemId = agentMessagesByTurnId.get(providerTurnId);
    if (byItemId === undefined) {
      byItemId = new Map<string, string>();
      agentMessagesByTurnId.set(providerTurnId, byItemId);
    }
    byItemId.set(itemId, text);
  };

  return (notification: CodexServerNotification): Effect.Effect<void> => {
    if (isUnknownServerNotification(notification)) {
      return Effect.void;
    }

    switch (notification.method) {
      case "turn/started":
        return Effect.gen(function* () {
          const turnRef = yield* options.turnRegistry.resolve(
            notification.params.threadId,
            notification.params.turn.id,
          );
          if (turnRef === undefined) {
            return;
          }
          yield* options.events.publish({
            type: "turn.started",
            startedAt: notification.params.turn.startedAt == null ? null : new Date(notification.params.turn.startedAt * 1000).toISOString(),
            providerSessionId: options.providerSessionId,
            at: nowIso(),
            ...turnRef,
          });
        });

      case "turn/completed": {
        const outcome = mapCodexTurnTerminalOutcome(notification.params.turn);
        if (outcome === null) {
          return Effect.void;
        }
        return Effect.gen(function* () {
          const turnRef = yield* options.turnRegistry.finish(
            notification.params.threadId,
            notification.params.turn.id,
          );
          if (turnRef === undefined) {
            return;
          }
          reasoningByTurn.delete(turnRef.providerTurnId);
          agentMessagesByTurnId.delete(turnRef.providerTurnId);
          yield* options.events.publish({
            type: "turn.terminal",
            startedAt: notification.params.turn.startedAt == null ? null : new Date(notification.params.turn.startedAt * 1000).toISOString(),
            endedAt: notification.params.turn.completedAt == null ? null : new Date(notification.params.turn.completedAt * 1000).toISOString(),
            providerSessionId: options.providerSessionId,
            at: nowIso(),
            ...turnRef,
            ...outcome,
          });
        });
      }

      case "mcpServer/startupStatus/updated": {
        const { name, error, failureReason, status, threadId } = notification.params;
        if (status !== "failed" && !error && !failureReason) return Effect.void;
        const message = name + "：" + (error || failureReason || "未提供失败原因");
        return options.events.publish({ type: "session.notice", at: nowIso(), providerSessionId: options.providerSessionId,
          ...(threadId ? { providerThreadId: threadId } : {}),
          notice: { noticeId: JSON.stringify([threadId ?? "", name, message]), source: "mcp", level: "warning", title: "MCP 服务启动失败", message },
        });
      }
      case "item/reasoning/summaryPartAdded":
      case "item/reasoning/summaryTextDelta":
      case "item/reasoning/textDelta":
        return Effect.gen(function* () {
          const p = notification.params;
          const ref = yield* options.turnRegistry.resolve(p.threadId, p.turnId);
          if (!ref) return;
          const items = reasoningByTurn.get(p.turnId) ?? new Map<string, { summary: string[]; content: string[] }>();
          reasoningByTurn.set(p.turnId, items);
          const parts = items.get(p.itemId) ?? { summary: [], content: [] };
          items.set(p.itemId, parts);
          if ("delta" in p) {
            if ("summaryIndex" in p) parts.summary[p.summaryIndex] = (parts.summary[p.summaryIndex] ?? "") + p.delta;
            else parts.content[p.contentIndex] = (parts.content[p.contentIndex] ?? "") + p.delta;
          }
          yield* options.events.publish({ type: "reasoning.updated", ...ref, at: nowIso(), providerSessionId: options.providerSessionId,
            reasoning: { reasoningId: p.itemId, providerTurnId: p.turnId, text: reasoningText(parts), streaming: true } });
        });
      case "item/agentMessage/delta":
        return Effect.gen(function* () {
          const turnRef = yield* options.turnRegistry.resolve(
            notification.params.threadId,
            notification.params.turnId,
          );
          if (turnRef === undefined) {
            return;
          }
          const nextText = appendAgentMessageDelta(
            turnRef.providerTurnId,
            notification.params.itemId,
            notification.params.delta,
          );
          yield* options.events.publish({
            type: "message.updated",
            providerSessionId: options.providerSessionId,
            at: nowIso(),
            ...turnRef,
            message: {
              messageId: notification.params.itemId,
              providerTurnId: turnRef.providerTurnId,
              role: "assistant",
              text: nextText,
            },
          });
        });

      case "item/commandExecution/outputDelta":
        return Effect.gen(function* () {
          const turnRef = yield* options.turnRegistry.resolve(
            notification.params.threadId,
            notification.params.turnId,
          );
          if (turnRef === undefined) {
            return;
          }
          yield* options.events.publish({
            type: "command_output.delta",
            providerSessionId: options.providerSessionId,
            at: nowIso(),
            ...turnRef,
            toolCallId: notification.params.itemId,
            stream: "stdout",
            delta: notification.params.delta,
          });
        });

      case "item/started":
      case "item/completed":
        return Effect.gen(function* () {
          const turnRef = yield* options.turnRegistry.resolve(
            notification.params.threadId,
            notification.params.turnId,
          );
          if (turnRef === undefined) {
            return;
          }
          const item = notification.params.item;
          if (item.type === "reasoning") {
            const items = reasoningByTurn.get(turnRef.providerTurnId) ?? new Map<string, { summary: string[]; content: string[] }>();
            reasoningByTurn.set(turnRef.providerTurnId, items);
            const previous = items.get(item.id);
            const parts = { summary: [...(item.summary?.length ? item.summary : previous?.summary ?? [])],
              content: [...(item.content?.length ? item.content : previous?.content ?? [])] };
            items.set(item.id, parts);
            yield* options.events.publish({ type: "reasoning.updated", ...turnRef, at: nowIso(), providerSessionId: options.providerSessionId,
              reasoning: { reasoningId: item.id, providerTurnId: turnRef.providerTurnId, text: reasoningText(parts), streaming: notification.method === "item/started" } });
            return;
          }
          if (item.type === "agentMessage") {
            setAgentMessageText(turnRef.providerTurnId, item.id, item.text);
            yield* options.events.publish({
              type: "message.updated",
              providerSessionId: options.providerSessionId,
              at: nowIso(),
              ...turnRef,
              message: {
                messageId: item.id,
                providerTurnId: turnRef.providerTurnId,
                role: "assistant",
                text: item.text,
              },
            });
            return;
          }
          const toolCall = mapItemToToolCall(item, turnRef.providerTurnId, notification.method === "item/started" ? "running" : "completed");
          if (toolCall === null) {
            return;
          }
          yield* options.events.publish({
            type: "tool_call.updated",
            providerSessionId: options.providerSessionId,
            at: nowIso(),
            ...turnRef,
            toolCall,
          });
        });

      case "serverRequest/resolved":
        return options.runtimeRequests.resolveRemote(
          String(notification.params.requestId),
        );

      case "error": {
        if (notification.params.willRetry) {
          return Effect.void;
        }
        return Effect.gen(function* () {
          const turnRef = yield* options.turnRegistry.finish(
            notification.params.threadId,
            notification.params.turnId,
          );
          if (turnRef === undefined) {
            return;
          }
          reasoningByTurn.delete(turnRef.providerTurnId);
          agentMessagesByTurnId.delete(turnRef.providerTurnId);
          yield* options.events.publish({
            type: "turn.terminal",
            providerSessionId: options.providerSessionId,
            at: nowIso(),
            ...turnRef,
            status: "failed",
            error: mapTurnErrorToErrorInfo(notification.params.error),
          });
        });
      }

      default:
        return Effect.void;
    }
  };
};

const makeSessionRuntime = (options: {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly providerSessionId: ProviderSessionId;
  readonly openInput: ProviderOpenSessionInput;
  readonly policy: CodexExecutionPolicy;
  readonly client: CodexAppServerClient;
}): Effect.Effect<ProviderSessionRuntime, never, Scope.Scope> =>
  Effect.gen(function* () {
    const sessionEvents = yield* makeSessionEvents(options.providerSessionId);
    const turnRegistry = makeTurnRegistry();
    const runtimeRequests = makeRuntimeRequests({
      providerSessionId: options.providerSessionId,
      client: options.client,
      turnRegistry,
      events: sessionEvents,
    });
    const handleNotification = makeNotificationHandler({
      providerSessionId: options.providerSessionId,
      turnRegistry,
      runtimeRequests,
      events: sessionEvents,
    });

    yield* sessionEvents.publish({
      type: "session.updated",
      providerSessionId: options.providerSessionId,
      at: nowIso(),
      status: "ready",
    });

    // Registered after client finalizer so LIFO scope close marks events closing before child termination fires awaitTermination.
    yield* Effect.addFinalizer(() => sessionEvents.close());

    yield* options.client.notifications.pipe(
      Stream.runForEach(handleNotification),
      Effect.forkScoped,
    );

    yield* options.client.serverRequests.pipe(
      Stream.runForEach(runtimeRequests.handleServerRequest),
      Effect.forkScoped,
    );

    yield* options.client.awaitTermination.pipe(
      Effect.catch((error) => sessionEvents.fail(toProviderSessionError(error))),
      Effect.forkScoped,
    );

    let activeSelection = options.openInput.selection;
    const ensureThread: ProviderSessionRuntime["ensureThread"] = (
      _input: ProviderEnsureThreadInput,
    ) =>
      options.client
        .request("thread/start", {
          cwd: options.openInput.policy.cwd,
          model: activeSelection.model,
          approvalPolicy: options.policy.approvalPolicy,
          sandbox: options.policy.sandbox,
        })
        .pipe(
          Effect.map((res): ProviderThreadId => res.thread.id),
          Effect.mapError((error) => toProviderSessionError(error)),
        );

    const resumeThread: ProviderSessionRuntime["resumeThread"] = (
      input: ProviderResumeThreadInput,
    ) =>
      options.client
        .request("thread/resume", {
          threadId: input.providerThreadId,
          cwd: options.openInput.policy.cwd,
          model: activeSelection.model,
          approvalPolicy: options.policy.approvalPolicy,
          sandbox: options.policy.sandbox,
        })
        .pipe(
          Effect.asVoid,
          Effect.mapError((error) => toProviderSessionError(error)),
        );

    const startTurn: ProviderSessionRuntime["startTurn"] = (input: ProviderTurnInput) => {
      const effort = selectionReasoningEffort(activeSelection);
      const tier = activeSelection.options?.find((option) => option.id === "serviceTier")?.value;
      const fast = activeSelection.options?.find((option) => option.id === "fast")?.value;
      const pendingTurnContext: Omit<ProviderTurnRef, "providerTurnId"> = {
        threadId: input.threadId,
        providerThreadId: input.providerThreadId,
        runId: input.runId,
        attemptId: input.attemptId,
      };
      const additionalContext = buildAdditionalContext(input.hostInstructions ?? []);

      return Effect.acquireUseRelease(
        turnRegistry.beginStart(pendingTurnContext),
        (ticket) =>
          options.client
            .request("turn/start", {
              threadId: input.providerThreadId,
              input: [{ type: "text", text: input.prompt }],
              model: activeSelection.model,
              cwd: options.openInput.policy.cwd,
              approvalPolicy: options.policy.approvalPolicy,
              sandboxPolicy: options.policy.sandboxPolicy,
              ...(typeof tier === "string"
                ? { serviceTier: tier === "default" ? null : tier }
                : typeof fast === "boolean"
                  ? { serviceTier: fast ? "fast" : null }
                  : {}),
              ...(effort === undefined ? {} : { effort }),
              ...(additionalContext === undefined ? {} : { additionalContext }),
            })
            .pipe(
              Effect.mapError((error) => toProviderSessionError(error)),
              Effect.tap((res) => turnRegistry.completeStart(ticket, res.turn.id)),
              Effect.map((res): ProviderTurnId => res.turn.id),
            ),
        (ticket) => turnRegistry.cancelStart(ticket),
      );
    };

    const interruptTurn: ProviderSessionRuntime["interruptTurn"] = (
      input: ProviderInterruptInput,
    ) =>
      options.client
        .request("turn/interrupt", {
          threadId: input.providerThreadId,
          turnId: input.providerTurnId,
        })
        .pipe(
          Effect.asVoid,
          Effect.mapError((error) => toProviderSessionError(error)),
        );

    const readThreadSnapshot: ProviderSessionRuntime["readThreadSnapshot"] = (
      input: ProviderReadThreadSnapshotInput,
    ) =>
      Effect.gen(function* () {
        const res = yield* options.client
          .request("thread/read", {
            threadId: input.providerThreadId,
            includeTurns: true,
          })
          .pipe(Effect.mapError((error) => toProviderSessionError(error)));
        const pendingRequests = yield* runtimeRequests.listForThread(
          input.providerThreadId,
        );
        return mapThreadSnapshot(input, res.thread, pendingRequests);
      });

    return {
      instanceId: options.instanceId,
      driverKind: options.driverKind,
      providerSessionId: options.providerSessionId,
      ensureThread,
      resumeThread,
      applyModelSelection: ({ selection }) => Effect.sync(() => { activeSelection = selection; }),
      startTurn,
      steerTurn: (input) => options.client.request("turn/steer", {
        threadId: input.providerThreadId,
        expectedTurnId: input.providerTurnId,
        input: [{ type: "text", text: input.prompt }],
      }).pipe(Effect.asVoid, Effect.mapError((error) => toProviderSessionError(error))),
      interruptTurn,
      respondToRuntimeRequest: runtimeRequests.respond,
      readThreadSnapshot,
      subscribeEvents: sessionEvents.subscribe,
    } satisfies ProviderSessionRuntime;
  });

export function createCodexAdapter(options: CreateCodexAdapterOptions): ProviderAdapter {
  const driverKind: ProviderDriverKind = options.driverKind ?? "codex";
  const getCapabilities: ProviderAdapter["getCapabilities"] = () =>
    Effect.succeed(CODEX_CAPABILITIES);

  const planSelectionTransition: NonNullable<ProviderAdapter["planSelectionTransition"]> = (
    input,
  ) => {
    if (
      input.current.instanceId === input.requested.instanceId &&
      input.current.model === input.requested.model &&
      JSON.stringify(input.current.options ?? []) ===
        JSON.stringify(input.requested.options ?? [])
    ) {
      return Effect.succeed({ kind: "unchanged" });
    }
    return Effect.succeed({ kind: input.current.instanceId === input.requested.instanceId ? "apply-in-place" : "reopen-session" });
  };

  const openSession: ProviderAdapter["openSession"] = (
    openInput: ProviderOpenSessionInput,
  ) =>
    Effect.gen(function* () {
      const providerSessionId: ProviderSessionId = `codex:${randomUUID()}`;
      const policy = mapRuntimeModeToCodexPolicy(openInput.policy.runtimeMode);
      const clientOptions = buildCodexClientOptions(options.settings, options.env, openInput.policy.cwd);

      const client = yield* makeCodexAppServerClient(clientOptions).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, options.spawner),
        Effect.mapError((error) => toProviderSessionError(error)),
      );

      yield* initializeCodexClient(client, options.clientInfo).pipe(
        Effect.mapError((error) => toProviderSessionError(error)),
      );

      return yield* makeSessionRuntime({
        instanceId: options.instanceId,
        driverKind,
        providerSessionId,
        openInput,
        policy,
        client,
      });
    });

  return {
    instanceId: options.instanceId,
    driverKind,
    getCapabilities,
    planSelectionTransition,
    openSession,
  };
}
