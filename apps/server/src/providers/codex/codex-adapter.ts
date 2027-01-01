import { authorizeTurnStart } from "./_internal/rpc-requests.ts";
import { codexTurnOptions } from "./_internal/model-options.ts";
import type { ServerProviderUsageLimits } from "@workloom/contracts";
import { isCodexAppServerError } from "./errors.ts";
import type {
  PendingRequest,
  ProviderInstanceId,
  ProviderDriverKind,
  CodexSettings,
  ProviderCapabilities,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
} from "@workloom/contracts";
import type { ChildProcessSpawner } from "effect/process";
import type {
  ProviderOpenSessionInput,
  ProviderSessionRuntime,
  ProviderEnsureThreadInput,
  ProviderResumeThreadInput,
  ProviderTurnInput,
  ProviderTurnRef,
  ProviderInterruptInput,
  ProviderReadThreadSnapshotInput,
  ProviderAdapter,
} from "@workloom/provider-core";
import { type CodexExecutionPolicy, buildAdditionalContext, executionModes, mapRuntimeModeToCodexPolicy } from "./_internal/turn-options.ts";
import type { CodexAppServerClient } from "./app-server-client.ts";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import { makeSessionEvents, nowIso } from "./_internal/session-events.ts";
import { canonicalizeSelectionOptions, makeDriverTurnRegistry } from "@workloom/provider-core";
import { makeRuntimeRequests } from "./_internal/runtime-requests.ts";
import { makeCodexInsights } from "./_internal/insights.ts";
import { makeNotificationHandler } from "./_internal/notifications.ts";
import * as Stream from "effect/Stream";
import { codexSessionError, toProviderSessionError } from "./_internal/session-error.ts";
import { mapThreadSnapshot } from "./_internal/transcript.ts";
import { randomUUID } from "node:crypto";
import { openClient, type AcquireClient, type AcquireReadClient, type ReadClient } from "./_internal/client-lease.ts";

import type { V2TurnStartParams__UserInput } from "./_generated/schema.gen.ts";

function turnItems(input: Pick<ProviderTurnInput, "prompt" | "attachments" | "skills">) {
  const items: V2TurnStartParams__UserInput[] = [];
  for (const skill of input.skills ?? []) items.push({ type: "skill", ...skill });
  const text = input.prompt ? [input.prompt] : [];
  for (const ref of input.attachments ?? []) {
    if (ref.kind === "image") items.push({ type: "localImage", path: ref.absPath });
    else text.push(`[Attached file ${JSON.stringify(ref.name)} is saved at: ${ref.absPath}]`);
  }
  if (text.length) items.unshift({ type: "text", text: text.join("\n\n") });
  return Effect.succeed(items);
}

export interface CreateCodexAdapterOptions {
  readonly applyUsageLimits?: ((limits: ServerProviderUsageLimits) => Effect.Effect<void>) | undefined;
  readonly instanceId: ProviderInstanceId;
  readonly driverKind?: ProviderDriverKind;
  readonly settings: CodexSettings;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly spawner: ChildProcessSpawner.ChildProcessSpawner["Service"];
  readonly acquireClient?: AcquireClient;
  readonly acquireReadClient?: AcquireReadClient;
  readonly clientInfo?: {
    readonly name: string;
    readonly title?: string;
    readonly version: string;
  };
}

export const CODEX_CAPABILITIES: ProviderCapabilities = {
  supportsMcpConfig: true,
  mcpToolsReachable: true,
  canEnforceReadOnly: true,
  compactionObservation: "post_notification",
  supportsResume: true,
  supportsInterrupt: true,
  supportsSteer: true,
  supportsRollback: false,
  supportsFork: true,
  supportsModelSelection: true,
  supportsUnload: false,
  supportsEventSubscription: true,
  supportedInteractionModes: ["default", "plan"],
  supportedRuntimeModes: executionModes,
};

function readNativeHistory(client: ReadClient, input: ProviderReadThreadSnapshotInput,
  pendingRequests: Effect.Effect<readonly PendingRequest[]> = Effect.succeed([])) {
  return Effect.gen(function* () {
    const { thread } = yield* client.request("thread/read", { threadId: input.providerThreadId, includeTurns: true })
      .pipe(Effect.mapError(toProviderSessionError));
    if (thread.id !== input.providerThreadId || (input.expectedCwd !== undefined && thread.cwd !== input.expectedCwd)) {
      return yield* Effect.fail(codexSessionError("codex.history_mismatch", { message: "Unexpected history thread" }));
    }
    return mapThreadSnapshot(input, thread, yield* pendingRequests);
  });
}

const makeSessionRuntime = (options: {
  readonly applyUsageLimits?: ((limits: ServerProviderUsageLimits) => Effect.Effect<void>) | undefined;
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly providerSessionId: ProviderSessionId;
  readonly openInput: ProviderOpenSessionInput;
  readonly policy: CodexExecutionPolicy;
  readonly client: CodexAppServerClient;
  readonly canDispatch: Effect.Effect<boolean>;
  readonly version: string | null;
}): Effect.Effect<ProviderSessionRuntime, never, Scope.Scope> =>
  Effect.gen(function* () {
    const sessionEvents = yield* makeSessionEvents(options.providerSessionId);
    const turnRegistry = makeDriverTurnRegistry("codex.turn_start_conflict");
    const runtimeRequests = makeRuntimeRequests({
      providerSessionId: options.providerSessionId,
      client: options.client,
      turnRegistry,
      events: sessionEvents,
    });
    const insights = makeCodexInsights(options.version, options.providerSessionId, sessionEvents.publish);
    const handleNotification = makeNotificationHandler({
      insights,
      applyUsageLimits: options.applyUsageLimits,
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
      Effect.andThen(options.client.awaitTermination),
      Effect.catch((error) => sessionEvents.fail(toProviderSessionError(error))),
      Effect.forkScoped,
    );

    yield* options.client.serverRequests.pipe(
      Stream.runForEach(runtimeRequests.handleServerRequest),
      Effect.forkScoped,
    );

    const baseInstructions = "Reference source files using paths relative to the current workspace or absolute paths inside it. Write previewable HTML and other artifacts inside that workspace. Do not use sandbox:/mnt/data/ links.";
    const instructions = options.openInput.orchestrationMcp?.staticInstructions;
    const developerInstructions = instructions ? baseInstructions + "\n\n" + instructions : baseInstructions;
    const threadConfig = { "tools.update_plan.enabled": true };
    let activeSelection = options.openInput.selection;
    const ensureThread: ProviderSessionRuntime["ensureThread"] = (
      _input: ProviderEnsureThreadInput,
    ) =>
      options.client
        .request("thread/start", {
          config: threadConfig,
          developerInstructions,
          cwd: options.openInput.policy.cwd,
          model: activeSelection.model,
          approvalsReviewer: options.policy.approvalsReviewer,
          approvalPolicy: options.policy.approvalPolicy,
          sandbox: options.policy.sandbox,
        })
        .pipe(
          Effect.map((res): ProviderThreadId => {
            insights?.bind(res.thread.id, res.model, true);
            return res.thread.id;
          }),
          Effect.mapError((error) => toProviderSessionError(error)),
        );

    const resumeThread: ProviderSessionRuntime["resumeThread"] = (
      input: ProviderResumeThreadInput,
    ) =>
      options.client
        .request("thread/resume", {
          config: threadConfig,
          developerInstructions,
          threadId: input.providerThreadId,
          cwd: options.openInput.policy.cwd,
          model: activeSelection.model,
          approvalsReviewer: options.policy.approvalsReviewer,
          approvalPolicy: options.policy.approvalPolicy,
          sandbox: options.policy.sandbox,
        })
        .pipe(
          Effect.mapError(toProviderSessionError),
          Effect.flatMap(res => res.thread.id === input.providerThreadId
            ? Effect.sync(() => { insights?.bind(res.thread.id, res.model, false); })
            : Effect.fail(codexSessionError("codex.resume_mismatch", {
              message: "Codex 恢复的会话与请求目标不一致，本次消息未发送。",
              dispatchDecision: "notSent",
            }))),
        );

    // Session acquisition may precede a long context build or a busy intent write.
    const checkProcess = options.canDispatch.pipe(Effect.flatMap(valid => valid ? Effect.void :
      Effect.fail(codexSessionError("codex.process_changed", {
        message: "Codex 进程或可执行文件已变化，本次请求未发送。请重试。",
        dispatchDecision: "notSent",
      }))));

    const startTurn: ProviderSessionRuntime["startTurn"] = (input: ProviderTurnInput) => {
      const turnOptions = codexTurnOptions(activeSelection);
      const pendingTurnContext: Omit<ProviderTurnRef, "providerTurnId"> = {
        threadId: input.threadId,
        providerThreadId: input.providerThreadId,
        runId: input.runId,
        attemptId: input.attemptId,
      };
      const planning = options.openInput.policy.interactionMode === "plan";
      const blocks = input.hostInstructions ?? [];
      const additionalContext = buildAdditionalContext(planning ? [...blocks, {
        kind: "runtime_info",
        key: "workloom_plan_questions",
        text: "Workloom can answer blocking request_user_input calls only. For questions use request_user_input, never request_user_input_async. Do not wait for an asynchronous reply.",
      }] : blocks);

      return Effect.acquireUseRelease(
        turnRegistry.beginStart(pendingTurnContext),
        (ticket) => turnItems(input).pipe(Effect.tap(() => checkProcess), Effect.flatMap(items =>
          options.client
            .request("turn/start", {
              threadId: input.providerThreadId,
              input: items,
              model: activeSelection.model,
              cwd: options.openInput.policy.cwd,
              approvalsReviewer: options.policy.approvalsReviewer,
              approvalPolicy: options.policy.approvalPolicy,
              sandboxPolicy: options.policy.sandboxPolicy,
              // Omitting the mode retains the previous turn's mode on a resumed native thread.
              collaborationMode: {
                mode: planning ? "plan" : "default",
                settings: { model: activeSelection.model, reasoning_effort: turnOptions.effort ?? null, developer_instructions: null },
              },
              ...turnOptions,
              ...(additionalContext === undefined ? {} : { additionalContext }),
            })
            .pipe(
              Effect.mapError((error) => toProviderSessionError(error)),
              Effect.tap((res) => turnRegistry.completeStart(ticket, res.turn.id)),
              Effect.map((res): ProviderTurnId => res.turn.id),
              Effect.provideService(authorizeTurnStart, input.authorizeStart),
            ))),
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
    ) => readNativeHistory(options.client, input, runtimeRequests.listForThread(input.providerThreadId));

    return {
      instanceId: options.instanceId,
      driverKind: options.driverKind,
      providerSessionId: options.providerSessionId,
      ensureThread,
      resumeThread,
      forkThread: ({ providerThreadId, keepThroughTurnId }) => options.client.request("thread/fork", {
        config: threadConfig,
        threadId: providerThreadId, ...(keepThroughTurnId !== undefined && { lastTurnId: keepThroughTurnId }), cwd: options.openInput.policy.cwd,
        approvalsReviewer: options.policy.approvalsReviewer,
        approvalPolicy: options.policy.approvalPolicy, sandbox: options.policy.sandbox, model: activeSelection.model,
      }).pipe(Effect.mapError(toProviderSessionError), Effect.flatMap(({ thread }) =>
        thread.id.trim().length > 0 && thread.id !== providerThreadId && thread.forkedFromId === providerThreadId && (keepThroughTurnId === undefined || thread.turns.at(-1)?.id === keepThroughTurnId)
          ? Effect.succeed(thread.id)
          : Effect.fail(codexSessionError("codex.fork_boundary", { message: "Fork did not confirm the requested last turn" })))),
      applyModelSelection: ({ selection }) => Effect.sync(() => {
        if (activeSelection.model !== selection.model) insights?.setModel(selection.model);
        activeSelection = selection;
      }),
      startTurn,
      steerTurn: (input) => turnItems(input).pipe(Effect.tap(() => checkProcess), Effect.flatMap(items => options.client.request("turn/steer", {
        threadId: input.providerThreadId,
        expectedTurnId: input.providerTurnId,
        input: items,
      }).pipe(Effect.asVoid, Effect.mapError((error) => toProviderSessionError(error))))),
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
  const acquire = (cwd: string) => options.acquireClient
    ? options.acquireClient(cwd) : openClient(options.settings, options.env, cwd, options);
  const acquireRead: AcquireReadClient = options.acquireReadClient ?? acquire;
  const normalizeConnectionError = (error: Effect.Error<ReturnType<typeof acquire>>) =>
    isCodexAppServerError(error.cause) ? toProviderSessionError(error.cause)
      : codexSessionError("codex.session_error", { message: error.message, cause: error });

  const planSelectionTransition: NonNullable<ProviderAdapter["planSelectionTransition"]> = (
    input,
  ) => {
    if (
      input.current.instanceId === input.requested.instanceId &&
      input.current.model === input.requested.model &&
      JSON.stringify(canonicalizeSelectionOptions(input.current.options)) ===
        JSON.stringify(canonicalizeSelectionOptions(input.requested.options))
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
      const mount = openInput.orchestrationMcp;
      const connection = mount ? openClient(options.settings, options.env, openInput.policy.cwd, options, mount)
        : acquire(openInput.policy.cwd);
      const { client, initialize, alive, canDispatch, canReuse } = yield* connection.pipe(
        Effect.mapError(normalizeConnectionError));
      const runtime = yield* makeSessionRuntime({
        applyUsageLimits: options.applyUsageLimits,
        instanceId: options.instanceId,
        driverKind,
        providerSessionId,
        openInput,
        policy,
        canDispatch: canDispatch ?? Effect.sync(alive),
        version: initialize.userAgent.match(/\b\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?\b/u)?.[0] ?? null,
        client,
      });
      return canReuse ? { ...runtime, canReuse } : runtime;
    });

  return {
    instanceId: options.instanceId,
    driverKind,
    getCapabilities,
    planSelectionTransition,
    readLocalHistory: cwd => thread => Effect.scoped(acquireRead(cwd).pipe(
      Effect.mapError(normalizeConnectionError),
      Effect.flatMap(({ client }) => readNativeHistory(client, thread)),
    )),
    openSession,
  };
}
