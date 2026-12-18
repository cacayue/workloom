import { randomUUID } from "node:crypto";
import type {
  DeliverableCandidateBaseline,
  HandoffConfirmationProposal,
  HandoffTransferBody,
  HandoffTransferResult,
  PendingRequest,
  ResponsibilityTransferAction,
  ThreadId,
} from "@workloom/contracts";
import type {
  ResponsibilityApprovalScope,
  ResponsibilityConfirmationRequestContext,
} from "../shared/ports/responsibility.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";

export const HOST_RESPONSIBILITY_SESSION_ID = "host:responsibility";

export interface PendingResponsibilityConfirmation {
  readonly id: string;
  readonly attemptId: string;
  readonly threadId: ThreadId;
  readonly callerRunId?: string;
  readonly operator: string;
  readonly body: HandoffTransferBody;
  readonly scope: ResponsibilityApprovalScope;
  readonly proposal: HandoffConfirmationProposal;
  readonly payloadHash: string;
  readonly createdAt: string;
  readonly request: PendingRequest;
  status: "pending" | "executing" | "approved" | "declined" | "expired";
}

function actionLabel(action: ResponsibilityTransferAction, expectedVersion: number): string {
  if (action === "complete") return "结案";
  if (action === "terminate") return "终止";
  return expectedVersion === 0 ? "首次正式移交" : "正式移交";
}

function formatCandidateLine(candidate: DeliverableCandidateBaseline | undefined): string | null {
  if (!candidate) return null;
  const parts: string[] = [];
  if (candidate.branch) parts.push(`分支 ${candidate.branch}`);
  if (candidate.headCommit) parts.push(`提交 ${candidate.headCommit.slice(0, 7)}`);
  if (candidate.dirtyFingerprint !== undefined) {
    parts.push(candidate.dirtyFingerprint === "clean" ? "工作区干净" : "含未提交改动");
  }
  return parts.length > 0 ? `候选基线：${parts.join(" · ")}` : null;
}

function formatConfirmationPrompt(
  body: HandoffTransferBody,
  context: ResponsibilityConfirmationRequestContext,
): string {
  const { scope, fromThreadTitle, toThreadTitle, effectiveCandidate, existingTitle, existingScopeBoundary } = context;
  const title = body.title?.trim() || existingTitle?.trim();
  const deliverable = title ? `${title}（${scope.deliverableRef}）` : scope.deliverableRef;
  const scopeBoundary = body.scopeBoundary?.trim() || existingScopeBoundary?.trim();
  const nextVersion = scope.expectedVersion + 1;
  const lines: string[] = [
    `确认${actionLabel(scope.action, scope.expectedVersion)}：${deliverable}`,
    `版本变更：v${scope.expectedVersion} → v${nextVersion}`,
  ];
  if (scope.action === "transfer") {
    const fromLabel = fromThreadTitle ? `${fromThreadTitle} (${scope.fromThreadId})` : (scope.fromThreadId ?? "—");
    lines.push(`责任变更：${fromLabel} → ${toThreadTitle} (${scope.toThreadId})`);
  } else {
    lines.push(`当前责任线程：${toThreadTitle} (${scope.toThreadId})`);
  }
  if (scopeBoundary) {
    lines.push(`交付范围：${scopeBoundary}`);
  }
  const candidateLine = formatCandidateLine(effectiveCandidate);
  if (candidateLine) {
    lines.push(candidateLine);
  }
  const associatedCount = (body.associatedDelegationIds?.length ?? 0) + (body.associatedInputIds?.length ?? 0);
  if (associatedCount > 0) {
    lines.push(`关联既有任务：${body.associatedDelegationIds?.length ?? 0} 项委派、${body.associatedInputIds?.length ?? 0} 项输入`);
  }
  lines.push(`依据说明：${body.authorizationBasis}`);
  lines.push("同意后将由 Host 重验写者、候选与版本并直接生效（不再发给模型）；若仅调研或不同意，请拒绝。");
  return lines.join("\n");
}

export class ResponsibilityConfirmationCoordinator {
  private readonly byId = new Map<string, PendingResponsibilityConfirmation>();
  private readonly byKey = new Map<string, string>();
  private readonly onChanged: (threadId: ThreadId) => void;

  constructor(onChanged: (threadId: ThreadId) => void) {
    this.onChanged = onChanged;
  }

  private requestKeyOf(threadId: ThreadId, deliverableRef: string, requestKey: string): string {
    return JSON.stringify([threadId, deliverableRef, requestKey]);
  }

  has(requestId: string): boolean {
    return this.byId.has(requestId);
  }

  listPending(threadId: ThreadId): PendingRequest[] {
    const result: PendingRequest[] = [];
    for (const entry of this.byId.values()) {
      if (entry.threadId === threadId && entry.status === "pending") {
        result.push(entry.request);
      }
    }
    return result;
  }

  createOrReuse(input: {
    readonly threadId: ThreadId;
    readonly callerRunId?: string;
    readonly operator: string;
    readonly body: HandoffTransferBody;
    readonly context: ResponsibilityConfirmationRequestContext;
    readonly at: string;
  }): HandoffTransferResult {
    const { threadId, callerRunId, operator, body, context, at } = input;
    const compositeKey = this.requestKeyOf(threadId, body.deliverableRef, body.requestKey);
    const existingId = this.byKey.get(compositeKey);
    if (existingId) {
      const existing = this.byId.get(existingId);
      if (existing && (existing.status === "pending" || existing.status === "executing")) {
        if (existing.payloadHash !== context.payloadHash) {
          return {
            kind: "conflict",
            reason: "request_key_conflict",
            current: null,
            message: "requestKey 已用于不同内容的待确认交接提案，拒绝覆盖。",
          };
        }
        return {
          kind: "confirmation_required",
          requestId: existing.id,
          proposal: existing.proposal,
          message: "该责任变更提案已在等待用户确认；用户确认后将由 Host 直接生效。",
        };
      }
      this.byKey.delete(compositeKey);
    }

    const id = `handoff:${randomUUID()}`;
    const attemptId = `host:${id}`;
    const proposal: HandoffConfirmationProposal = {
      deliverableRef: context.scope.deliverableRef,
      action: context.scope.action,
      fromThreadId: context.scope.fromThreadId,
      toThreadId: context.scope.toThreadId,
      expectedVersion: context.scope.expectedVersion,
      requestKey: body.requestKey,
      ...(body.title !== undefined && { title: body.title }),
      ...(body.scopeBoundary !== undefined && { scopeBoundary: body.scopeBoundary }),
      ...(context.effectiveCandidate !== undefined && { candidateBaseline: context.effectiveCandidate }),
    };
    const request: PendingRequest = {
      id,
      attemptId,
      providerSessionId: HOST_RESPONSIBILITY_SESSION_ID,
      providerTurnId: null,
      status: "pending",
      kind: "approval",
      prompt: formatConfirmationPrompt(body, context),
      allowedDecisions: ["accept", "decline"],
    };
    const bodyWithCandidate: HandoffTransferBody = context.effectiveCandidate && !body.candidateBaseline
      ? { ...body, candidateBaseline: context.effectiveCandidate }
      : body;
    const entry: PendingResponsibilityConfirmation = {
      id,
      attemptId,
      threadId,
      ...(callerRunId && { callerRunId }),
      operator,
      body: bodyWithCandidate,
      scope: context.scope,
      proposal,
      payloadHash: context.payloadHash,
      createdAt: at,
      request,
      status: "pending",
    };
    this.byId.set(id, entry);
    this.byKey.set(compositeKey, id);
    this.onChanged(threadId);
    return {
      kind: "confirmation_required",
      requestId: id,
      proposal,
      message: "缺少已核验的用户责任授权；已向用户发起确认请求，用户确认后将由 Host 直接生效，无需再次调用模型。",
    };
  }

  claimForResolution(
    threadId: ThreadId,
    requestId: string,
    attemptId: string | undefined,
  ): PendingResponsibilityConfirmation {
    const entry = this.byId.get(requestId);
    if (!entry || entry.threadId !== threadId) {
      throw new RuntimeError("Runtime:RequestNotFound");
    }
    if (entry.status !== "pending") {
      throw new RuntimeError("Runtime:RequestExpired");
    }
    if (attemptId !== undefined && attemptId !== entry.attemptId) {
      throw new RuntimeError("Runtime:RequestExpired");
    }
    entry.status = "executing";
    return entry;
  }

  finalize(
    entry: PendingResponsibilityConfirmation,
    finalStatus: "approved" | "declined" | "expired",
  ): void {
    entry.status = finalStatus;
    const compositeKey = this.requestKeyOf(entry.threadId, entry.body.deliverableRef, entry.body.requestKey);
    if (this.byKey.get(compositeKey) === entry.id) {
      this.byKey.delete(compositeKey);
    }
    this.onChanged(entry.threadId);
  }

  clearForThread(threadId: ThreadId): void {
    let changed = false;
    for (const entry of this.byId.values()) {
      if (entry.threadId === threadId && entry.status === "pending") {
        entry.status = "expired";
        const compositeKey = this.requestKeyOf(entry.threadId, entry.body.deliverableRef, entry.body.requestKey);
        if (this.byKey.get(compositeKey) === entry.id) {
          this.byKey.delete(compositeKey);
        }
        changed = true;
      }
    }
    if (changed) this.onChanged(threadId);
  }

  clearAll(): void {
    const affected = new Set<ThreadId>();
    for (const entry of this.byId.values()) {
      if (entry.status === "pending") {
        entry.status = "expired";
        affected.add(entry.threadId);
      }
    }
    this.byKey.clear();
    for (const threadId of affected) this.onChanged(threadId);
  }
}
