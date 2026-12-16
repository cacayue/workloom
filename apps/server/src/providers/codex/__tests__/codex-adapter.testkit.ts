import { expect } from "@effect/vitest";
import type { CodexSettings, ModelSelection } from "@workloom/contracts";
import type {
  ProviderOpenSessionInput,
  ProviderRuntimePolicy,
  ProviderSessionError,
  ProviderSessionEvent,
  ProviderSessionRuntime,
} from "@workloom/provider-core";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { ChildProcessSpawner } from "effect/process";

import { createCodexAdapter, type CreateCodexAdapterOptions } from "../codex-adapter.ts";
import {
  makeInMemoryProcessHandle,
  withLiveTimeout,
  type InMemoryProcessHandle,
  type OutgoingJsonRpcFrame,
} from "./fake-process.testkit.ts";

type RpcHandlerResult =
  | { readonly kind: "result"; readonly value: unknown }
  | {
      readonly kind: "error";
      readonly code: number;
      readonly message: string;
      readonly data?: unknown;
    }
  | { readonly kind: "ignore" };

type RpcHandler = (
  frame: OutgoingJsonRpcFrame,
  ctx: {
    readonly sendJsonl: InMemoryProcessHandle["sendJsonl"];
  },
) => Effect.Effect<RpcHandlerResult>;

export interface FakeHarnessOptions {
  readonly applyUsageLimits?: CreateCodexAdapterOptions["applyUsageLimits"];
  readonly writeResponse?: Effect.Effect<void, PlatformError.PlatformError>;
  readonly spawnError?: PlatformError.PlatformError;
  readonly handlers?: Readonly<Record<string, RpcHandler>>;
  readonly settings?: Partial<CodexSettings>;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly clientInfo?: CreateCodexAdapterOptions["clientInfo"];
}

export interface FakeCodexHarness extends Omit<InMemoryProcessHandle, "handle"> {
  readonly adapter: ReturnType<typeof createCodexAdapter>;
  readonly commands: Array<
    Parameters<ChildProcessSpawner.ChildProcessSpawner["Service"]["spawn"]>[0]
  >;
}

const DEFAULT_SETTINGS: CodexSettings = {
  enabled: true,
  binaryPath: "",
  homePath: "",
  shadowHomePath: "",
  launchArgs: "",
  customModels: [],
};

const DEFAULT_SELECTION: ModelSelection = {
  instanceId: "codex-default",
  model: "test-model-a",
};

const DEFAULT_POLICY: ProviderRuntimePolicy = {
  runtimeMode: "auto",
  interactionMode: "default",
  cwd: "/tmp/workloom-test",
};

export const makeOpenInput = (
  overrides: {
    readonly selection?: ModelSelection;
    readonly policy?: Partial<ProviderRuntimePolicy>;
  } = {},
): ProviderOpenSessionInput => ({
  selection: overrides.selection ?? DEFAULT_SELECTION,
  policy: {
    ...DEFAULT_POLICY,
    ...overrides.policy,
  },
});

export const WIRE_TS_MS = 1_700_000_000_000;

export const makeWireThread = (
  overrides: {
    readonly id?: string;
    readonly name?: string | null;
    readonly turns?: readonly unknown[];
  } = {},
) => ({
  id: overrides.id ?? "prov-thread-1",
  cliVersion: "0.172.0",
  createdAt: 1_700_000_000,
  cwd: "/tmp/workloom-test",
  ephemeral: false,
  modelProvider: "openai",
  name: overrides.name ?? null,
  preview: "",
  projectId: null,
  sessionId: "sess-1",
  source: "appServer" as const,
  status: { type: "idle" as const },
  turns: overrides.turns ?? [],
  updatedAt: 1_700_000_000,
});

const makeWireThreadResponse = (
  overrides: {
    readonly id?: string;
    readonly name?: string | null;
    readonly turns?: readonly unknown[];
  } = {},
) => ({
  approvalPolicy: "on-request" as const,
  approvalsReviewer: "user" as const,
  cwd: "/tmp/workloom-test",
  model: "test-model-a",
  modelProvider: "openai",
  sandbox: { type: "workspaceWrite" as const },
  thread: makeWireThread(overrides),
});

const defaultRpcResult = (frame: OutgoingJsonRpcFrame): RpcHandlerResult => {
  switch (frame.method) {
    case "initialize":
      return {
        kind: "result",
        value: {
          userAgent: "fake-codex",
          codexHome: "/tmp/codex-home",
          platformFamily: "unix",
          platformOs: "linux",
        },
      };
    case "thread/start":
      return {
        kind: "result",
        value: makeWireThreadResponse(),
      };
    case "thread/resume":
      return {
        kind: "result",
        value: makeWireThreadResponse(),
      };
    case "turn/start":
      return {
        kind: "result",
        value: {
          turn: { id: "prov-turn-1", status: "inProgress", items: [], error: null },
        },
      };
    case "turn/interrupt":
      return { kind: "result", value: {} };
    case "thread/read":
      return {
        kind: "result",
        value: {
          thread: makeWireThread(),
        },
      };
    default:
      return { kind: "ignore" };
  }
};

export const makeFakeCodexHarness = (
  options: FakeHarnessOptions = {},
): Effect.Effect<FakeCodexHarness, never, Scope.Scope> =>
  Effect.gen(function* () {
    const commands: FakeCodexHarness["commands"] = [];
    const { handle, ...peer } = yield* makeInMemoryProcessHandle({
      onOutgoing: (frame, _index, sendJsonl) =>
        Effect.gen(function* () {
          if (frame.result !== undefined && options.writeResponse) yield* options.writeResponse;
          if (typeof frame.method !== "string" || frame.id === undefined) {
            return;
          }
          const custom = options.handlers?.[frame.method];
          const decision = custom ? yield* custom(frame, { sendJsonl }) : defaultRpcResult(frame);
          if (decision.kind === "result") {
            yield* sendJsonl({ id: frame.id, result: decision.value }).pipe(Effect.ignore);
            return;
          }
          if (decision.kind === "error") {
            yield* sendJsonl({
              id: frame.id,
              error: {
                code: decision.code,
                message: decision.message,
                ...(decision.data === undefined ? {} : { data: decision.data }),
              },
            }).pipe(Effect.ignore);
          }
        }),
    });

    const spawner = ChildProcessSpawner.make((command) =>
      Effect.suspend(() => {
        commands.push(command);
        return options.spawnError === undefined
          ? Effect.succeed(handle)
          : Effect.fail(options.spawnError);
      }),
    );

    const adapter = createCodexAdapter({
      applyUsageLimits: options.applyUsageLimits,
      instanceId: "codex-default",
      settings: {
        ...DEFAULT_SETTINGS,
        ...options.settings,
      },
      ...(options.env === undefined ? {} : { env: options.env }),
      ...(options.clientInfo === undefined ? {} : { clientInfo: options.clientInfo }),
      spawner,
    });

    return { ...peer, adapter, commands };
  });

export const takeOutgoingRequest = (
  harness: FakeCodexHarness,
  expectedMethod: string,
): Effect.Effect<OutgoingJsonRpcFrame> =>
  Effect.gen(function* () {
    const frame = yield* withLiveTimeout(
      Queue.take(harness.outgoing),
      `outgoing request '${expectedMethod}'`,
    );
    expect(
      frame.method,
      `Expected outgoing '${expectedMethod}', got ${JSON.stringify(frame)}`,
    ).toBe(expectedMethod);
    return frame;
  });

export const takeOutgoingResponse = (
  harness: FakeCodexHarness,
  expectedId: unknown,
): Effect.Effect<OutgoingJsonRpcFrame> =>
  Effect.gen(function* () {
    const frame = yield* withLiveTimeout(
      Queue.take(harness.outgoing),
      `outgoing response for '${String(expectedId)}'`,
    );
    expect(
      frame.method,
      `Expected outgoing response for '${String(expectedId)}', got request/notification ${JSON.stringify(frame)}`,
    ).toBeUndefined();
    expect(
      frame.id,
      `Expected outgoing response id '${String(expectedId)}', got ${JSON.stringify(frame)}`,
    ).toBe(expectedId);
    return frame;
  });

export const openReadySession = (
  harness: FakeCodexHarness,
  input: ProviderOpenSessionInput = makeOpenInput(),
): Effect.Effect<ProviderSessionRuntime, ProviderSessionError, Scope.Scope> =>
  Effect.gen(function* () {
    const runtime = yield* harness.adapter.openSession(input);
    yield* takeOutgoingRequest(harness, "initialize");
    const initialized = yield* takeOutgoingRequest(harness, "initialized");
    expect(initialized.id).toBeUndefined();
    return runtime;
  });

export const startTestTurn = (
  harness: FakeCodexHarness,
  runtime: ProviderSessionRuntime,
  ids: {
    readonly threadId: string;
    readonly runId: string;
    readonly attemptId: string;
    readonly prompt?: string;
  },
) =>
  Effect.gen(function* () {
    const providerThreadId = yield* runtime.ensureThread({ threadId: ids.threadId });
    yield* takeOutgoingRequest(harness, "thread/start");
    const providerTurnId = yield* runtime.startTurn({
      threadId: ids.threadId,
      providerThreadId,
      runId: ids.runId,
      attemptId: ids.attemptId,
      prompt: ids.prompt ?? "test prompt",
    });
    yield* takeOutgoingRequest(harness, "turn/start");
    return { providerThreadId, providerTurnId };
  });

export const collectEventsUntil = (
  events: Stream.Stream<ProviderSessionEvent, ProviderSessionError>,
  predicate: (collected: readonly ProviderSessionEvent[]) => boolean,
): Effect.Effect<readonly ProviderSessionEvent[], ProviderSessionError> =>
  Effect.gen(function* () {
    const collected: Array<ProviderSessionEvent> = [];
    const done = yield* Deferred.make<void, ProviderSessionError>();
    let matched = false;
    const fiber = yield* events.pipe(
      Stream.runForEach((event) =>
        Effect.suspend(() => {
          if (matched) {
            return Effect.void;
          }
          collected.push(event);
          if (predicate(collected)) {
            matched = true;
            return Deferred.succeed(done, undefined).pipe(Effect.asVoid);
          }
          return Effect.void;
        }),
      ),
      Effect.matchCauseEffect({
        onFailure: (cause) => Deferred.failCause(done, cause).pipe(Effect.asVoid),
        onSuccess: () =>
          Deferred.die(
            done,
            new Error(
              `Event stream ended before matching predicate (collected ${collected.length} events)`,
            ),
          ).pipe(Effect.asVoid),
      }),
      Effect.forkChild,
    );
    yield* Deferred.await(done).pipe(Effect.ensuring(Fiber.interrupt(fiber)));
    return collected;
  });
