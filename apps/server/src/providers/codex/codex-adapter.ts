import type { CodexSettings, ErrorInfo, IsoDateTime, ModelSelection, ProviderApprovalDecision, ProviderCapabilities, ProviderDriverKind, ProviderInstanceId, ProviderSessionId, ProviderThreadId, ProviderTurnId, ProviderUserInputAnswers, RuntimeMode, RuntimeRequest, RuntimeRequestId,ThreadId } from "@workloom/contracts";
import { ChildProcessSpawner } from "effect/process";
import { isUnknownServerNotification, type CodexServerNotification, type CodexServerRequest, type JsonRpcId } from "./protocol.ts";
import { ProviderSessionError, type ProviderAdapter, type ProviderEnsureThreadInput, type ProviderInterruptInput, type ProviderOpenSessionInput,type ProviderReadThreadSnapshotInput,type ProviderResumeThreadInput,type ProviderRuntimeRequestResponseInput,type ProviderSessionEvent, type ProviderSessionEventSubscription, type ProviderSessionMessage, type ProviderSessionRuntime, type ProviderSessionToolCall, type ProviderThreadSnapshot, type ProviderTurnInput, type ProviderTurnRef, type ProviderTurnTerminalOutcome } from "@workloom/provider-core";
import type { CodexAppServerError } from "./errors.ts";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import type * as Cause from "effect/Cause";
import * as Stream from "effect/Stream";

import { randomUUID } from "node:crypto";
import { makeCodexAppServerClient, type CodexAppServerClient, type CodexAppServerClientOptions } from "./app-server-client.ts";


export interface CreateCodexAdapterOptions {
    readonly instanceId: ProviderInstanceId;
    readonly driverKind?: ProviderDriverKind;
    readonly settings: CodexSettings;
    readonly env?: Readonly<Record<string,string | undefined>>;
    readonly spawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
    readonly clientInfo? : {
        readonly name: string;
        readonly title?: string;
        readonly version: string;
    };
}

interface PendingServerRequest {
    readonly rpcId: JsonRpcId;
    readonly method: "item/commandExecution/requestApproval" | "item/fileChange/requestApproval" | "item/tool/requestUserInput";
    readonly providerThreadId: ProviderThreadId;
    readonly request: RuntimeRequest & { readonly status: "pending" };
    readonly turnRef?: ProviderTurnRef;
}

const CODEX_CAPABILITIES: ProviderCapabilities = {
  supportsResume: true,
  supportsInterrupt: true,
  supportsSteer: false,
  supportsRollback: false,
  supportsFork: false,
  supportsModelSelection: false,
  supportsUnload: false,
  supportsEventSubscription: true,
  supportedRuntimeModes: [
    "approval-required",
    "auto-accept-edits",
    "auto",
    "full-access",
  ],
};

function nowIso(): IsoDateTime {
  return new Date().toISOString();
}

function toProviderSessionError(
  error: CodexAppServerError,
  fallbackCode = "codex.session_error"
): ProviderSessionError {
  switch (error._tag){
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
        code: `codex.rpc.${error.code}`,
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

function mapRuntimeModeToCodexPolicy(mode: RuntimeMode): {
  readonly approvalPolicy: "untrusted" | "on-request" | "never";
  readonly sandbox: "read-only" | "workspace-write" | "danger-full-access";
  readonly sandboxPolicy:
    | { readonly type: "readOnly" }
    | { readonly type: "workspaceWrite" }
    | { readonly type: "dangerFullAccess" }
} {
  switch (mode) {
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

function extractReasoningEffort(selection: ModelSelection): string | undefined {
  const entry = selection.options?.find(
    (option) => option.id === "reasoningEffort" || option.id === "effort",
  );
  return typeof entry?.value === "string" ? entry.value : undefined;
}

function tokenizLaunchArgs(raw: string): readonly string[] {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return [];
  }
  const tokens: Array<string> = [];
  let current = "";
  let quote: "'" | '"' | undefined;
  let escaping = false;
  for(const ch of trimmed){
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote !== undefined) {
      if (ch === quote) {
        quote = undefined;
      } else{
        current += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return tokens;
}

function mapApprovalDecision(
  descision: ProviderApprovalDecision,
): "accept" | "acceptForSession" | "decline" | "cancel" {
  switch (descision){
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
  for( const [questionId, value] of Object.entries(answers)){
    mapped[questionId] = { answers: [value] };
  }
  return mapped;
}

function mapTurnErrorToErrorInfo(
  error: {readonly message: string; readonly codexErrorInfo?: unknown} | null | undefined
): ErrorInfo {
  if (error === null || error === undefined) {
    return { message: "Codex turn failed."};
  }
  const code = typeof error.codexErrorInfo === "string" ? error.codexErrorInfo : undefined;

  return {
    message: error.message,
    ...(code === undefined ? {} : {code})
  }
}

function mapCodexTurnTerminalOutcom(
  turn: {
    readonly status: "completed" |  "interrupted" | "failed" | "inProgress";
    readonly error? : { readonly message: string; readonly codexErrorInfo?: unknown } | null;
  }
): ProviderTurnTerminalOutcome | null {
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

function mapItemToToolCall(item:{ readonly id: string, readonly type: string; readonly [key: string]: unknown },
  providerTurnId: ProviderTurnId
): ProviderSessionToolCall | null {
    if (item.type === "commandExecution") {
    const status =
      item.status === "completed"
        ? "completed"
        : item.status === "failed" || item.status === "declined"
          ? "failed"
          : "running";
    return {
      toolCallId: item.id,
      providerTurnId,
      name: typeof item.command === "string" ? item.command : "commandExecution",
      status,
    };
  }
  if (item.type === "fileChange") {
    const status =
      item.status === "completed"
        ? "completed"
        : item.status === "failed" || item.status === "declined"
          ? "failed"
          : "running";
    return {
      toolCallId: item.id,
      providerTurnId,
      name: "fileChange",
      status,
    };
  }
  if (item.type === "mcpToolCall") {
    const tool = typeof item.tool === "string" ? item.tool : "mcpToolCall";
    const status =
      item.status === "completed"
        ? "completed"
        : item.status === "failed"
          ? "failed"
          : "running";
    return {
      toolCallId: item.id,
      providerTurnId,
      name: tool,
      status,
    };
  }
  return null;
}

export function createCodexAdapter(options: CreateCodexAdapterOptions): ProviderAdapter {
  const driverKind: ProviderDriverKind = options.driverKind ?? "codex";
  const getCapabilities: ProviderAdapter["getCapabilities"] = ()=> Effect.succeed(CODEX_CAPABILITIES);

  const planSelectionTransition: NonNullable<ProviderAdapter["planSelectionTransition"]> =( input ) => {
    if (input.current.instanceId === input.requested.instanceId &&
      input.current.model === input.requested.model &&
      JSON.stringify(input.current.options ?? []) === JSON.stringify(input.requested.options ?? [])
    ) {
      return Effect.succeed({ kind: "unchanged" })
    }
    return Effect.succeed({ kind: "reopen-session" })
  };

  // : Effect.Effect<ProviderSessionRuntime, ProviderSessionError, Scope.Scope>
  const openSession: ProviderAdapter["openSession"] = (
    openInput: ProviderOpenSessionInput
  ) =>
    Effect.gen(function* () {
      const providerSessionId: ProviderSessionId = `codex:${randomUUID()}`;
      const policy = mapRuntimeModeToCodexPolicy(openInput.policy.runtimeMode);

      const env: Record<string, string | undefined> = {
        ...process.env,
        ...options.env,
        ...(options.settings.homePath.length > 0
          ? { CODEX_HOME: options.settings.homePath } : {}),
      };

      const lanchArgs = tokenizLaunchArgs(options.settings.launchArgs);
      const clientOptions: CodexAppServerClientOptions = {
        ...(options.settings.binaryPath.length > 0
          ?  { binaryPath: options.settings.binaryPath }
          : {}
        ),
        ...(lanchArgs.length > 0 ? {args: lanchArgs}: {}),
        cwd: openInput.policy.cwd,
        env,
        extendEnv: false,
      };

      const client: CodexAppServerClient = yield* makeCodexAppServerClient(clientOptions).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, options.spawner),
        Effect.catch((error) => Effect.fail(toProviderSessionError(error))),
      );

      yield* client
        .request("initialize", {
          clientInfo: options.clientInfo ?? {
            name: "workloom",
            title: "Workloom",
            version: "0.1.0",
          },
          capabilities: {
            experimentalApi: true,
          },
        })
        .pipe(Effect.mapError((error) => toProviderSessionError(error)));

      yield* client.notify("initialized")
        .pipe(Effect.mapError((error) => toProviderSessionError(error)));

      const theardsByProviderId = new Map<ProviderThreadId, ThreadId>();
      const turnsByProviderTurnId = new Map<ProviderTurnId, ProviderTurnRef>();
      const pendingTurnStartsByProviderThreadId = new Map<
        ProviderThreadId,
        Omit<ProviderTurnRef, "providerTurnId">
      >();
      const pendingRequests = new Map<RuntimeRequestId, PendingServerRequest>();
      const agentMessagesByItemId = new Map<string, string>();

      const subscribers = new Set<
        Queue.Queue<ProviderSessionEvent, ProviderSessionError | Cause.Done<void>>
      >();
      const defaultEventQueue = yield* Queue.unbounded<
        ProviderSessionEvent,
        ProviderSessionError | Cause.Done<void>
      >();
      subscribers.add(defaultEventQueue);
      let closing = false;
      let terminalError: ProviderSessionError | undefined;

      const emit = (event: ProviderSessionEvent): Effect.Effect<void> =>
        Effect.forEach(
          [...subscribers],
          (queue) => Queue.offer(queue, event).pipe(Effect.ignore),
          { discard: true }
        );

      const closeAllSubscribers = (): Effect.Effect<void> =>
        Effect.forEach(
          [...subscribers],
          (queue) => Queue.end(queue).pipe(Effect.ignore),
          { discard: true }
        );

      const failAllSubscribers = (error: ProviderSessionError): Effect.Effect<void> =>
        Effect.suspend(() => {
          terminalError = error;
          return Effect.forEach(
            [...subscribers],
            (queue) => Queue.fail(queue, error).pipe(Effect.ignore),
            { discard: true },
          );
        });

      yield* emit({
        type: "session.updated",
        providerSessionId,
        at: nowIso(),
        status: "ready"
      });

      yield* Effect.addFinalizer(() =>
        Effect.suspend(() => {
          closing = true;
          return emit({
            type: "session.updated",
            providerSessionId,
            at: nowIso(),
            status: "closing",
          }).pipe(Effect.andThen(closeAllSubscribers));
        }),
      );

      const resolveTurnRef = (
        providerThreadId: string,
        providerTurnId: string,
      ): ProviderTurnRef | undefined => {
        const existing = turnsByProviderTurnId.get(providerTurnId);
        if (existing !== undefined) {
          return existing;
        }
        const pending = pendingTurnStartsByProviderThreadId.get(providerThreadId);
        if (pending === undefined) {
          return undefined;
        }
        const resolved: ProviderTurnRef = {
          ...pending,
          providerTurnId,
        };
        turnsByProviderTurnId.set(providerTurnId, resolved);
        return resolved;
      };

      const handleNOtification = (notification: CodexServerNotification): Effect.Effect<void> => {
        if (isUnknownServerNotification(notification)) {
          return Effect.void;
        }

        switch (notification.method) {
          case "turn/started": {
            const turnRefS = resolveTurnRef(
              notification.params.threadId,
              notification.params.turn.id,
            );
            if (turnRefS === undefined) {
              return Effect.void;
            }

            return emit({
              type: "turn.started",
              providerSessionId,
              at: nowIso(),
              ...turnRefS,
            });
          }

          case "turn/completed": {
            const turnRefC = resolveTurnRef(
              notification.params.threadId,
              notification.params.turn.id
            );
            if (turnRefC === undefined) {
              return Effect.void;
            }
            const outcome = mapCodexTurnTerminalOutcom(notification.params.turn);
            if (outcome === null) {
              return Effect.void;
            }
            turnsByProviderTurnId.delete(notification.params.turn.id);
            return emit({
              type: "turn.terminal",
              providerSessionId,
              at: nowIso(),
              ...turnRefC,
              ...outcome
            })
          }

          case "item/agentMessage/delta":{
            const turnRefi = resolveTurnRef(notification.params.threadId, notification.params.turnId);
            if (turnRefi === undefined) {
              return Effect.void;
            }
            const prev = agentMessagesByItemId.get(notification.params.itemId) ?? "";
            const nextText = `${prev}${notification.params.delta}`;
            agentMessagesByItemId.set(notification.params.itemId, nextText);
            return emit({
              type: "message.updated",
              providerSessionId,
              at: nowIso(),
              ...turnRefi,
              message: {
                messageId: notification.params.itemId,
                providerTurnId: turnRefi.providerTurnId,
                role: "assistant",
                text: nextText,
              }
            })
          }

          case "item/commandExecution/outputDelta": {
            const turnRefO = resolveTurnRef(
              notification.params.threadId,
              notification.params.turnId,
            )
            if (turnRefO === undefined) {
              return Effect.void;
            }
            return emit({
              type: "command_output.delta",
              providerSessionId,
              at: nowIso(),
              ...turnRefO,
              toolCallId: notification.params.itemId,
              stream: "stdout",
              delta: notification.params.delta
            })
          }
          case "item/started":
          case "item/completed": {
            const turnRefSC = resolveTurnRef(
              notification.params.threadId,
              notification.params.turnId
            );
            if (turnRefSC === undefined) {
              return Effect.void;
            }
            const item = notification.params.item;
            if (item.type === 'agentMessage') {
              agentMessagesByItemId.set(item.id, item.text);
              return emit({
                type: "message.updated",
                providerSessionId,
                at: nowIso(),
                ...turnRefSC,
                message: {
                  messageId: item.id,
                  providerTurnId: turnRefSC.providerTurnId,
                  role: "assistant",
                  text: item.text
                }
              })
            }
            const toolCall = mapItemToToolCall(item, turnRefSC.providerTurnId);
            if (toolCall === null) {
              return Effect.void;
            }
            return emit({
              type: "tool_call.updated",
              providerSessionId,
              at: nowIso(),
              ...turnRefSC,
              toolCall
              });
          }
          case "serverRequest/resolved": {
            const requestId = String(notification.params.requestId);
            const entry = pendingRequests.get(requestId);
            if (entry === undefined) {
              return Effect.void;
            }

            pendingRequests.delete(requestId);
            const resolvedRequest: RuntimeRequest = {
              ...entry.request,
              status: "resolved"
            };

            return emit({
              type: "runtime_request.updated",
              providerSessionId,
              at: nowIso(),
              request: resolvedRequest,
              ...(entry.turnRef === undefined
                ? {scope : "session" as const}
                : { scope: "turn" as const, ...entry.turnRef }
              )
            });
          }

          case "error": {
            if (notification.params.willRetry) {
              return Effect.void;
            }
            const turnRefe = resolveTurnRef(
              notification.params.threadId,
              notification.params.turnId
            );

            if (turnRefe === undefined) {
              return Effect.void
            }
            turnsByProviderTurnId.delete(notification.params.turnId);
            return emit({
              type: "turn.terminal",
              providerSessionId,
              at: nowIso(),
              ...turnRefe,
              status: "failed",
              error: mapTurnErrorToErrorInfo(notification.params.error)
            })
          }

          default:
            return Effect.void;
        }
      };

      const handleServerRequest = (serverReq: CodexServerRequest): Effect.Effect<void> => {
        if ("unknown" in serverReq) {
          return client
            .respondError(serverReq.id, {
              code: -32601,
              message: `Method not found: ${serverReq.method}`
            })
            .pipe(Effect.ignore)
        }
        const requsetId: RuntimeRequestId = String(serverReq.id);
        const at = nowIso();

        if (serverReq.method === "item/commandExecution/requestApproval") {
          const turnRef = resolveTurnRef(
            serverReq.params.threadId,
            serverReq.params.turnId
          )
          const request: RuntimeRequest & { readonly status: "pending" } = {
            id: requsetId,
            providerSessionId,
            providerTurnId: serverReq.params.turnId,
            status: "pending",
            kind: "approval",
            prompt:
              serverReq.params.command ??
              serverReq.params.reason ??
              "Approve command execution?",
              allowedDecisions: [ "accept", "acceptForSession", "decline", "cancel" ],
          };
          pendingRequests.set(requsetId, {
            rpcId: serverReq.id,
            method: serverReq.method,
            providerThreadId: serverReq.params.threadId,
            request,
            ...(turnRef === undefined ? {} : {turnRef}),
          });
          return emit({
            type: "runtime_request.updated",
            providerSessionId,
            at,
            request,
            ...(turnRef === undefined)
              ? { scope: "session" as const }
              : { scope: "turn" as const, ...turnRef }
          });
        }

        if (serverReq.method === 'item/fileChange/requestApproval') {
          const turnRef = resolveTurnRef(serverReq.params.threadId, serverReq.params.turnId);
          const request: RuntimeRequest & { readonly status: "pending" } = {
            id: requsetId,
            providerSessionId,
            providerTurnId: serverReq.params.turnId,
            status: "pending",
            kind: "approval",
            prompt:
              serverReq.params.reason ??
              (
                serverReq.params.grantRoot
                ? `Approve file change under ${serverReq.params.grantRoot}?`
                : `Approve file changes?`
              ),allowedDecisions: ["accept","acceptForSession", "decline", "cancel"],
          };
          pendingRequests.set(requsetId, {
            rpcId: serverReq.id,
            method: serverReq.method,
            providerThreadId: serverReq.params.threadId,
            request,
            ...(turnRef === undefined ? {} : { turnRef }),
          });

          return emit({
            type: "runtime_request.updated",
            providerSessionId,
            at,
            request,
            ...(turnRef === undefined)
              ? { scope: "session" as const }
              : { scope: "turn" as const, ...turnRef }
          });
        }

        if (serverReq.method === 'item/tool/requestUserInput') {
          const turnRef = resolveTurnRef(serverReq.params.threadId, serverReq.params.turnId);
          const request: RuntimeRequest & { readonly status: "pending" } = {
            id: requsetId,
            providerSessionId,
            providerTurnId: serverReq.params.turnId,
            status: "pending",
            kind: "user_input",
            questions: serverReq.params.questions.map((q) => ({
              id: q.id,
              prompt: q.question
            })),
          };
          pendingRequests.set(requsetId, {
            rpcId: serverReq.id,
            method: serverReq.method,
            providerThreadId: serverReq.params.threadId,
            request,
            ...(turnRef === undefined ? {} : { turnRef }),
          });

          return emit({
            type: "runtime_request.updated",
            providerSessionId,
            at,
            request,
            ...(turnRef === undefined)
              ? { scope: "session" as const }
              : { scope: "turn" as const, ...turnRef }
          });
        }

        return client
          .respondError(serverReq.id, {
            code: -32601,
            message: `Unsupported server request: ${serverReq.method}`
          })
          .pipe(Effect.ignore);
      };

      yield* client.notifications.pipe(
        Stream.runForEach(handleNOtification),
        Effect.forkScoped
      );

      yield* client.serverRequests.pipe(
        Stream.runForEach(handleServerRequest),
        Effect.forkScoped
      );

      yield* client.awaitTermination.pipe(
        Effect.catch((error) => {
          if (closing) {
            return Effect.void;
          }
          return failAllSubscribers(toProviderSessionError(error));
        }),
        Effect.forkScoped,
      );

      const ensureThread: ProviderSessionRuntime["ensureThread"] = (
        input: ProviderEnsureThreadInput,
      ) =>
        client
          .request("thread/start", {
            cwd: openInput.policy.cwd,
            model: openInput.selection.model,
            approvalPolicy: policy.approvalPolicy,
            sandbox: policy.sandbox
          })
          .pipe(
            Effect.map((res) => {
              const providerThreadId: ProviderThreadId = res.thread.id;
              theardsByProviderId.set(providerThreadId, input.threadId);
              return providerThreadId;
            }),
            Effect.mapError((error) => toProviderSessionError(error)),
          );
      const resumeThread:ProviderSessionRuntime["resumeThread"] = (
        input: ProviderResumeThreadInput
      ) =>
        client.request("thread/resume", {
          threadId: input.providerThreadId,
          cwd: openInput.policy.cwd,
          model: openInput.selection.model,
          approvalPolicy: policy.approvalPolicy,
          sandbox: policy.sandbox,
        })
        .pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              theardsByProviderId.set(input.providerThreadId, input.threadId);
            })
          ),
          Effect.asVoid,
          Effect.mapError((error) => toProviderSessionError(error))
        );

      const startTurn: ProviderSessionRuntime["startTurn"] = (
        input: ProviderTurnInput
      ) =>
          Effect.gen(function* () {
            theardsByProviderId.set(input.providerThreadId, input.threadId);
            const effort = extractReasoningEffort(openInput.selection);
            const pendingTurnContext: Omit<ProviderTurnRef, "providerTurnId"> = {
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              runId: input.runId,
              attemptId: input.attemptId,
            };
            pendingTurnStartsByProviderThreadId.set(input.providerThreadId, pendingTurnContext);
            const response = yield* client
              .request("turn/start", {
                threadId: input.providerThreadId,
                input: [{ type: "text", text: input.prompt }],
                model: openInput.selection.model,
                cwd: openInput.policy.cwd,
                approvalPolicy: policy.approvalPolicy,
                sandboxPolicy: policy.sandboxPolicy,
                ...(effort === undefined ? {} : { effort }),
              })
              .pipe(
                Effect.mapError((error) => toProviderSessionError(error)),
                Effect.ensuring(
                  Effect.sync(() => {
                    if (
                      pendingTurnStartsByProviderThreadId.get(input.providerThreadId) ===
                      pendingTurnContext
                    ) {
                      pendingTurnStartsByProviderThreadId.delete(input.providerThreadId);
                    }
                  }),
                ),
              );
            const providerTurnId: ProviderTurnId = response.turn.id;
            turnsByProviderTurnId.set(providerTurnId, {
              ...pendingTurnContext,
              providerTurnId,
            });
            return providerTurnId;
          });

      const interruptTurn: ProviderSessionRuntime["interruptTurn"] = (
        input: ProviderInterruptInput
      ) =>
        client.request("turn/interrupt", {
          threadId: input.providerThreadId,
          turnId: input.providerTurnId
        })
        .pipe(
          Effect.asVoid,
          Effect.mapError((error) => toProviderSessionError(error))
        );

      const respondToRuntimeRequest: ProviderSessionRuntime["respondToRuntimeRequest"] = (
        input: ProviderRuntimeRequestResponseInput
      ) =>
        Effect.gen(function* () {
          const entry = pendingRequests.get(input.requestId);
          if (entry === undefined) {
            return yield* Effect.fail(
              new ProviderSessionError({
                code: "codex.request_not_found",
                message: `Pending runtime request '${input.requestId}' was not found`
              }),
            );
          }
          if (input.kind === 'approval') {
            if (
              entry.method !== "item/fileChange/requestApproval" &&
              entry.method !== "item/commandExecution/requestApproval"
            ) {
              return yield* Effect.fail(
                new ProviderSessionError({
                  code: "codex.request_kind_mismatch",
                  message: `Runtime request '${input.requestId}' expects user_input, not approval`
                })
              );
            }
            yield* client
              .respond(entry.rpcId, {
                decision: mapApprovalDecision(input.decision)
              })
              .pipe(Effect.mapError((error) => toProviderSessionError(error) ))
          } else {
            if (entry.method !== "item/tool/requestUserInput") {
              return yield* Effect.fail(
                new ProviderSessionError({
                  code: "codex.request_kind_mismatch",
                  message: `Runtime request '${input.requestId}' expects approval, not user_input`
                })
              )
            };

            yield* client
              .respond(entry.rpcId, {
                answers: mapToolRequestUserInputAnswers(input.answers)
              })
              .pipe(Effect.mapError((error) => toProviderSessionError(error)))
          }

          pendingRequests.delete(input.requestId);
          yield* emit({
            type: "runtime_request.updated",
            providerSessionId,
            at: nowIso(),
            request: {
              ...entry.request,
              status: "resolved"
            },
            ...(entry.turnRef === undefined
              ? { scope: "session" as const}
              : { scope: "turn" as const, ...entry.turnRef }
            )
          });
        });

      const readThreadSnapshot: ProviderSessionRuntime["readThreadSnapshot"] = (
        input: ProviderReadThreadSnapshotInput
      ) =>
        client.request("thread/read", {
          threadId: input.providerThreadId,
          includeTurns: true,
        })
        .pipe(
          Effect.map((res): ProviderThreadSnapshot => {
            const messages: Array<ProviderSessionMessage> = [];
            const toolCalls: Array<ProviderSessionToolCall> = [];

            for(const turn of res.thread.turns){
              for(const item of turn.items){
                if (item.type === "userMessage") {
                  const text = item.content
                    .map((part) => (part.type === "text" ? part.text : ""))
                    .join("");

                  messages.push({
                    messageId: item.id,
                    providerTurnId: turn.id,
                    role: "user",
                    text
                  });
                } else if (item.type === "agentMessage"){
                  messages.push({
                    messageId: item.id,
                    providerTurnId: turn.id,
                    role: "assistant",
                    text: item.text
                  });
                } else {
                  const toolCall = mapItemToToolCall(item, turn.id);
                  if (toolCall !== null) {
                    toolCalls.push(toolCall);
                  }
                }
              }
            }
            const lastTurn = res.thread.turns.at(-1);
            let latestTurn: ProviderThreadSnapshot["latestTurn"] = null;
            if (lastTurn !== undefined) {
              const outcome = mapCodexTurnTerminalOutcom(lastTurn);
              latestTurn = outcome === null
               ? { providerTurnId: lastTurn.id, status: "running" }
                : { providerTurnId: lastTurn.id, ...outcome };

            }
            const threadPendingRequests = [...pendingRequests.values()]
              .filter((entry) => entry.providerThreadId === input.providerThreadId)
              .map((entry) => entry.request);

            return {
              threadId: input.threadId,
              providerThreadId: input.providerThreadId,
              capturedAt: nowIso(),
              title: res.thread.name ?? null,
              latestTurn,
              messages,
              toolCalls,
              pendingRequests: threadPendingRequests
            };
          }),
          Effect.mapError((error) => toProviderSessionError(error))
        )

      const subscribeEvents: NonNullable<ProviderSessionRuntime["subscribeEvents"]> = () =>
          Effect.acquireRelease(
            Effect.gen(function* () {
              const queue = yield* Queue.unbounded<
                ProviderSessionEvent,
                ProviderSessionError | Cause.Done<void>
              >();
              if (terminalError !== undefined) {
                yield* Queue.fail(queue, terminalError).pipe(Effect.ignore);
                return queue;
              }
              if (closing) {
                yield* Queue.end(queue).pipe(Effect.ignore);
                return queue;
              }
              subscribers.add(queue);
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
        instanceId: options.instanceId,
        driverKind,
        providerSessionId,
        events: Stream.fromQueue(defaultEventQueue),
        ensureThread,
        resumeThread,
        startTurn,
        interruptTurn,
        respondToRuntimeRequest,
        readThreadSnapshot,
        subscribeEvents,
      } satisfies ProviderSessionRuntime
    });

  return {
    instanceId: options.instanceId,
    driverKind,
    getCapabilities,
    planSelectionTransition,
    openSession
  }
}