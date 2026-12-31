import { requestDockHeight } from "@/features/thread/request-dock-height";
import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { CheckCircle2, LoaderCircle, MessageSquare, Square, WifiOff, XCircle } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type Ref, useRef, useState } from "react";
import type {
  PendingRequest,
  ProviderUserInputQuestion,
  RespondRuntimeRequestBody,
  RuntimeRequestAnswer,
  RuntimeRequestDecisionOutcome,
  RuntimeRequestDecisionRecord,
  RuntimeRequestReview,
} from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ThreadFailureMessage } from "./thread-failure-message";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { threads } from "./api";

const labels = { accept: "approveOnce", acceptForSession: "approveSession", acceptAlways: "approveAlways", decline: "declineRequest", cancel: "cancelRequest" } as const;

const keys = { accept: "Y", acceptForSession: "A", decline: "N", cancel: undefined, acceptAlways: undefined } as const;

type Draft = { selected: string[]; text: string; custom: boolean };
export type AnswerDrafts = Map<string, Draft>;
const emptyDraft: Draft = { selected: [], text: "", custom: false };

export type DecisionReceiptDisplayOutcome = RuntimeRequestDecisionOutcome | RuntimeRequestReview["state"] | "invalidated" | "resolved";

const RECEIPT_META = {
  unconfirmed: { labelKey: "decisionUnconfirmed", toneClass: "text-amber", icon: "stopped" },
  auditPending: { labelKey: "decisionAuditPending", toneClass: "text-secondary", icon: "answered" },
  allowed: { labelKey: "decisionReceiptAllowed", toneClass: "text-sage", icon: "allowed" },
  declined: { labelKey: "decisionReceiptDeclined", toneClass: "text-danger", icon: "declined" },
  cancelled: { labelKey: "decisionReceiptCancelled", toneClass: "text-muted", icon: "stopped" },
  answered: { labelKey: "decisionReceiptAnswered", toneClass: "text-sage", icon: "answered" },
  invalidated: { labelKey: "decisionReceiptInvalidated", toneClass: "text-muted", icon: "stopped" },
  resolved: { labelKey: "decisionReceiptResolved", toneClass: "text-secondary", icon: "allowed" },
} as const satisfies Record<
  DecisionReceiptDisplayOutcome,
  { labelKey: string; toneClass: string; icon: "allowed" | "declined" | "stopped" | "answered" }
>;

/**
 * Compact read-only receipt backed by durable Host decision records or explicit stop/expiry facts.
 * Never renders interactive submit buttons so a completed decision cannot be resubmitted.
 */
export function DecisionReceiptRow({
  requestId,
  sourceLabel,
  sourceKind = "main",
  outcome,
  promptSummary,
}: {
  requestId: string;
  sourceLabel: string;
  sourceKind?: "main" | "member" | undefined;
  outcome: DecisionReceiptDisplayOutcome;
  promptSummary?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  const meta = RECEIPT_META[outcome];
  return (
    <output
      data-receipt-id={requestId}
      data-owner-kind={sourceKind}
      className="flex min-w-0 items-center gap-2 rounded-md border border-hairline bg-subtle/40 px-2.5 py-1.5 text-xs text-secondary"
    >
      {meta.icon === "allowed" ? (
        <CheckCircle2 className={cn("size-3.5 shrink-0", meta.toneClass)} aria-hidden />
      ) : meta.icon === "declined" ? (
        <XCircle className={cn("size-3.5 shrink-0", meta.toneClass)} aria-hidden />
      ) : meta.icon === "answered" ? (
        <MessageSquare className={cn("size-3.5 shrink-0", meta.toneClass)} aria-hidden />
      ) : (
        <Square className={cn("size-3 shrink-0", meta.toneClass)} aria-hidden />
      )}
      <span data-i18n-preserve className="min-w-0 max-w-1/3 truncate font-medium text-primary" title={sourceLabel}>{sourceLabel}</span>
      <span className={cn("shrink-0 font-medium", meta.toneClass)}>{t(meta.labelKey)}</span>
      {promptSummary && (
        <span data-i18n-preserve className="min-w-0 flex-1 truncate text-muted" title={promptSummary}>
          {promptSummary}
        </span>
      )}
    </output>
  );
}

export function ApprovalPreview({ request, pending }: { request: PendingRequest; pending: readonly PendingRequest[] }) {
  const { t } = useTranslation("workbench");
  if (request.kind !== "approval") return null;
  const current = request.attemptId && pending.some(item => item.kind === "approval" &&
    item.attemptId === request.attemptId && item.id === request.id);
  return <Card surface="instrument" className="space-y-2 p-3 text-sm">
    <p className="whitespace-pre-wrap break-words" data-i18n-preserve>{request.prompt}</p>
    <output className="text-secondary">{t(current ? "inspectRequestPreview" : "inspectRequestUnavailable")}</output>
  </Card>;
}

export function RuntimeRequestDock({ children, ref, pendingApproval }: { children: ReactNode; ref?: Ref<HTMLDivElement>; pendingApproval?: boolean }) {
  return <div ref={ref} tabIndex={-1} data-pending-approval-dock={pendingApproval ? "" : undefined} className={requestDockHeight + " mb-2 space-y-2 overflow-y-auto"}>
    {children}
  </div>;
}

export function RuntimeRequestCard({
  threadId,
  request,
  refresh,
  disabled,
  offline,
  sourceLabel,
  sourceKind = "main",
  onResolved,
}: {
  threadId: string;
  request: PendingRequest;
  refresh: (force: boolean) => void;
  disabled?: boolean | undefined;
  offline?: boolean | undefined;
  sourceLabel?: string | undefined;
  sourceKind?: "main" | "member" | undefined;
  onResolved?: ((decision: RuntimeRequestDecisionRecord) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [unconfirmed, setUnconfirmed] = useState(false);
  return (
    <div className="space-y-1.5">
      <RuntimeRequestView
        request={request}
        source={sourceLabel ?? t("decisionSourceMain")}
        sourceKind={sourceKind}
        offline={offline}
        disabled={disabled || unconfirmed}
        onRespond={async body => {
          try {
            const result = await threads.respondRequest(threadId, request.id, body);
            if (result.status === "resolved" && result.decision) {
              onResolved?.(result.decision);
            } else {
              setUnconfirmed(true);
            }
            refresh(true);
          } catch (cause) {
            const failure = toThreadFailure("respondUnconfirmed", cause);
            if (failure.code === RUNTIME_ERROR_CODES.OutcomeUnknown) refresh(true);
            if (failure.code !== RUNTIME_ERROR_CODES.RequestExpired && failure.code !== RUNTIME_ERROR_CODES.RequestNotFound) {
              setUnconfirmed(true);
            }
            throw cause;
          }
        }}
      />
      {unconfirmed && (
        <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-amber">
          <output>{t("decisionUnknown")}</output>
          <Button type="button" size="xs" variant="outline" disabled={offline} onClick={() => refresh(true)}>
            {t("decisionRecheck")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function RuntimeRequestView({
  request,
  disabled,
  offline,
  onRespond,
  source,
  sourceKind = "main",
  saved,
  onDraft,
  labelled: _labelled,
}: {
  labelled?: boolean;
  saved?: AnswerDrafts | undefined;
  onDraft?: (answers: AnswerDrafts) => void;
  request: PendingRequest;
  source?: string | undefined;
  sourceKind?: "main" | "member" | undefined;
  disabled?: boolean | undefined;
  offline?: boolean | undefined;
  onRespond?: (body: RespondRuntimeRequestBody) => Promise<void>;
}) {
  const { t } = useTranslation("workbench");
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const attemptId = request.attemptId;
  const [error, setError] = useState<ThreadFailure>();
  const rejected = error?.code === RUNTIME_ERROR_CODES.RequestExpired || error?.code === RUNTIME_ERROR_CODES.RequestNotFound;
  const isOffline = !!offline;
  const blocked = disabled || isOffline || busy || !attemptId || !onRespond || rejected;
  const [drafts, setDrafts] = useState(() => saved ?? new Map<string, Draft>());
  const questions = request.kind === "user_input" ? request.questions : [];
  const shortcutQuestion = questions.find(q => q.options?.length);
  function update(id: string, patch: Partial<Draft>) {
    const next = new Map(drafts).set(id, { ...emptyDraft, ...drafts.get(id), ...patch });
    setDrafts(next);
    onDraft?.(next);
  }
  function choose(q: ProviderUserInputQuestion, id: string) {
    const { selected } = drafts.get(q.id) ?? emptyDraft;
    update(q.id, q.multiSelect ? { selected: selected.includes(id)
      ? selected.filter(item => item !== id) : [...selected, id] } : { selected: [id], custom: false });
  }
  const answers = Object.fromEntries(questions.map(q => {
    const { selected, custom, text } = drafts.get(q.id) ?? emptyDraft;
    const values = q.options?.length ? [...selected, ...(custom && text.trim() ? [text] : [])] : [text];
    return [q.id, q.multiSelect ? values.filter(value => value.trim()) : values[0] ?? ""];
  })) as Record<string, string | string[]>;
  async function submit(body: RuntimeRequestAnswer) {
    if (blocked || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await onRespond({ ...body, attemptId });
    } catch (cause) {
      setError(toThreadFailure("respondUnconfirmed", cause));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }
  function handleShortcut(event: KeyboardEvent<HTMLButtonElement>) {
    if (blocked || !shortcutQuestion || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      !/^[1-9]$/.test(event.key)) return;
    const option = shortcutQuestion.options?.[Number(event.key) - 1];
    if (option) { event.preventDefault(); choose(shortcutQuestion, option.id); }
  }
  function handleApprovalShortcut(event: KeyboardEvent<HTMLButtonElement>) {
    if (request.kind !== "approval" || blocked || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]"))) return;
    const decision = request.allowedDecisions.find(item => keys[item] === event.key.toUpperCase());
    if (decision) { event.preventDefault(); void submit({ kind: "approval", decision }); }
  }
  if (rejected && request.kind === "approval") return <ApprovalPreview request={request} pending={[]} />;
  return (
    <Card
      surface={request.kind === "approval" ? "instrument" : "workplane"}
      data-runtime-request={onRespond ? JSON.stringify([request.attemptId, request.id]) : undefined}
      tabIndex={onRespond ? -1 : undefined}
      data-decision-card={request.id}
      data-owner-kind={sourceKind}
      className={cn(
        "rounded-lg px-3 py-2.5 text-sm shadow-none",
        isOffline && "border-amber/40",
      )}
    >
      <fieldset disabled={blocked} className="min-w-0 space-y-2">
        <legend className="sr-only">
          {source ? `${source} ` : ""}{request.kind === "approval" ? t("approvalRequest") : t("answerRequest")}
        </legend>
        {(source || isOffline || (busy && !isOffline)) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {source && (
              <Badge tone={sourceKind === "member" ? "stale" : "blue"} truncate>
                <span data-i18n-preserve>{source}</span>
              </Badge>
            )}
            {isOffline && (
              <span className="inline-flex items-center gap-1 text-action-notice text-amber">
                <WifiOff aria-hidden className="size-3" />
                {t("decisionOfflineReadOnly")}
              </span>
            )}
            {busy && !isOffline && (
              <span className="inline-flex items-center gap-1 text-[11px] text-sage">
                <LoaderCircle aria-hidden className="size-3 motion-safe:animate-spin" />
                {t("decisionSubmitting")}
              </span>
            )}
          </div>
        )}
        {request.kind === "approval" ? (
          <>
            <p data-i18n-preserve className="whitespace-pre-wrap break-words text-[15px]/6 font-medium text-primary">
              {request.prompt}
            </p>
            <div className="flex flex-wrap gap-2">
              {request.allowedDecisions.map(decision => (
                <Button
                  key={decision}
                  type="button"
                  size="sm"
                  className="min-h-[30px] text-[13px]"
                  aria-label={t(labels[decision])}
                  onKeyDown={handleApprovalShortcut}
                  aria-keyshortcuts={keys[decision]}
                  variant={decision === "accept" ? "ink" : decision === "decline" || decision === "cancel" ? "danger" : "outline"}
                  onClick={() => void submit({ kind: "approval", decision })}
                >
                  {t(labels[decision])}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <>
            {questions.length > 1 && <p className="text-xs text-secondary">{t("answerAll")}</p>}
            {questions.map(q => {
              const draft = drafts.get(q.id) ?? emptyDraft;
              return (
                <fieldset key={q.id} className="min-w-0 space-y-1.5">
                  <legend data-i18n-preserve className="text-sm text-primary">
                    {q.header && <span className="block text-xs font-medium text-secondary">{q.header}</span>}
                    {q.prompt}
                  </legend>
                  {q.options?.map((option, index) => (
                    <Button
                      key={option.id}
                      type="button"
                      onKeyDown={handleShortcut}
                      aria-pressed={draft.selected.includes(option.id)}
                      variant={draft.selected.includes(option.id) ? "ink" : "outline"}
                      className="h-auto w-full justify-start whitespace-normal py-2 text-left"
                      onClick={() => choose(q, option.id)}
                    >
                      {index < 9 && <span aria-hidden="true">{index + 1}.</span>}
                      <span data-i18n-preserve>
                        {option.label}
                        {option.description && <span className="block font-normal">{option.description}</span>}
                      </span>
                    </Button>
                  ))}
                  {!!q.options?.length && q.allowCustomInput && (
                    <Button
                      type="button"
                      variant="outline"
                      onKeyDown={handleShortcut}
                      aria-pressed={draft.custom}
                      onClick={() => update(q.id, { custom: !draft.custom, ...(!q.multiSelect && { selected: [] }) })}
                    >
                      {t("customAnswer")}
                    </Button>
                  )}
                  {(!q.options?.length || draft.custom) && (
                    <input
                      required={!draft.selected.length}
                      aria-label={q.prompt}
                      type={q.isSecret ? "password" : "text"}
                      className="mt-1 block w-full rounded-sm border border-hairline bg-subtle px-2 py-1"
                      value={draft.text}
                      onChange={event => update(q.id, { text: event.target.value })}
                    />
                  )}
                </fieldset>
              );
            })}
            <Button
              type="button"
              variant="outline"
              onKeyDown={handleShortcut}
              disabled={!Object.values(answers).every(value => typeof value === "string" ? value.trim() : value.length)}
              onClick={() => void submit({ kind: "user_input", answers })}
            >
              {t("submitAnswers")}
            </Button>
          </>
        )}
        {error && <div role="alert" className="text-xs text-danger"><ThreadFailureMessage failure={error} /></div>}
      </fieldset>
    </Card>
  );
}
