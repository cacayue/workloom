import type { JsonRpcId, CodexServerRequest } from "../protocol.ts";
import type {
  ProviderThreadId,
  ProviderTurnId,
  PendingRequest,
  ProviderApprovalDecision,
  ProviderUserInputAnswers,
  ProviderSessionId,
  RuntimeRequestId,
} from "@workloom/contracts";
import { type ProviderTurnRef, type ProviderRuntimeRequestResponseInput, ProviderSessionError } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import type { CodexAppServerClient } from "../app-server-client.ts";
import type { TurnRegistry } from "@workloom/provider-core";
import { type SessionEvents, nowIso } from "./session-events.ts";
import { toProviderSessionError } from "./session-error.ts";

type SupportedServerRequestMethod =
  | "item/commandExecution/requestApproval"
  | "item/fileChange/requestApproval"
  | "item/tool/requestUserInput";

interface PendingServerRequest {
  readonly rpcId: JsonRpcId;
  readonly method: SupportedServerRequestMethod;
  readonly providerThreadId: ProviderThreadId;
  readonly providerTurnId: ProviderTurnId;
  readonly request: PendingRequest;
  readonly turnRef?: ProviderTurnRef;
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
          prompt: [
            serverReq.params.command && `Command: ${serverReq.params.command}`,
            serverReq.params.reason && `Reason: ${serverReq.params.reason}`,
            serverReq.params.networkApprovalContext && `Network: ${serverReq.params.networkApprovalContext.protocol} · ${serverReq.params.networkApprovalContext.host}`,
          ].filter(Boolean).join("\n") || "Approve command execution?",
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

export interface RuntimeRequests {
  readonly handleServerRequest: (serverReq: CodexServerRequest) => Effect.Effect<void>;
  readonly resolveRemote: (requestId: RuntimeRequestId) => Effect.Effect<void>;
  readonly respond: (
    input: ProviderRuntimeRequestResponseInput,
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly listForThread: (
    providerThreadId: ProviderThreadId,
  ) => Effect.Effect<readonly PendingRequest[]>;
}

export const makeRuntimeRequests = (options: {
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
