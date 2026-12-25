import { requestDockHeight } from "@/features/thread/request-dock-height";
import { RUNTIME_ERROR_CODES } from "@workloom/contracts";
import { type KeyboardEvent, type ReactNode, type Ref, useState } from "react";
import type { PendingRequest, ProviderUserInputQuestion, RespondRuntimeRequestBody, RuntimeRequestAnswer } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ThreadFailureMessage } from "./thread-failure-message";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";
import { Card } from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { Button } from "@/components/ui/button";
import { threads } from "./api";

const labels = { accept: "approveOnce", acceptForSession: "approveSession", acceptAlways: "approveAlways", decline: "declineRequest", cancel: "cancelRequest" } as const;

const keys = { accept: "Y", acceptForSession: "A", decline: "N", cancel: undefined, acceptAlways: undefined } as const;

type Draft = { selected: string[]; text: string; custom: boolean };
export type AnswerDrafts = Map<string, Draft>;
const emptyDraft: Draft = { selected: [], text: "", custom: false };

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

export function RuntimeRequestDock({ children, ref }: { children: ReactNode; ref?: Ref<HTMLDivElement> }) {
  return <div ref={ref} tabIndex={-1} className={requestDockHeight + " mb-2 space-y-2 overflow-y-auto"}>
    {children}
  </div>;
}

export function RuntimeRequestCard({ threadId, request, refresh, disabled }: { threadId: string; request: PendingRequest; refresh: (force: boolean) => void; disabled?: boolean }) {
  return <RuntimeRequestView request={request} disabled={disabled} onRespond={async body => {
    await threads.respondRequest(threadId, request.id, body);
    refresh(true);
  }} />;
}

export function RuntimeRequestView({ request, disabled, onRespond, source, saved, onDraft, labelled }: {
  labelled?: boolean;
  saved?: AnswerDrafts | undefined;
  onDraft?: (answers: AnswerDrafts) => void;
  request: PendingRequest;
  source?: string;
  disabled?: boolean | undefined;
  onRespond?: (body: RespondRuntimeRequestBody) => Promise<void>;
}) {
  const { t } = useTranslation("workbench");
  const [busy, setBusy] = useState(false);
  const attemptId = request.attemptId;
  const [error, setError] = useState<ThreadFailure>();
  const rejected = error?.code === RUNTIME_ERROR_CODES.RequestExpired || error?.code === RUNTIME_ERROR_CODES.RequestNotFound;
  const blocked = disabled || busy || !attemptId || !onRespond || rejected;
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
    if (blocked) return;
    setBusy(true);
    setError(undefined);
    try {
      await onRespond({ ...body, attemptId });
    } catch (cause) {
      setError(toThreadFailure("respondUnconfirmed", cause));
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
  return <Card data-runtime-request={onRespond ? JSON.stringify([request.attemptId, request.id]) : undefined}
    tabIndex={onRespond ? -1 : undefined} surface={request.kind === "approval" ? "instrument" : "workplane"} className={source ? "px-3 py-2 text-sm" : "p-3 text-sm"}>
    <fieldset disabled={blocked} className={source ? "min-w-0 space-y-1.5" : "min-w-0 space-y-2"}>
      <legend className={labelled ? "sr-only" : "font-medium"}>{request.kind === "approval" && <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-signal ring-4 ring-signal-soft motion-pulse motion-reduce:animate-none" />}{request.kind === "approval" ? t("approvalRequest") : t("answerRequest")}{source && <span data-i18n-preserve className="ml-2 text-xs font-normal text-secondary">{source}</span>}</legend>
      {!source && <p>{t("pendingRequestHint")}</p>}
      {request.kind === "approval" ? <>
        <p data-i18n-preserve className="whitespace-pre-wrap break-words">{request.prompt}</p>
        <div className="flex flex-wrap gap-2">{request.allowedDecisions.map(decision =>
          <Button key={decision} aria-label={t(labels[decision])} onKeyDown={handleApprovalShortcut} aria-keyshortcuts={keys[decision]} variant={decision === "accept" ? "ink" : decision === "decline" || decision === "cancel" ? "danger" : "outline"} onClick={() => void submit({ kind: "approval", decision })}>{t(labels[decision])}{keys[decision] && <Kbd><span aria-hidden="true" data-key={keys[decision]} className="after:content-[attr(data-key)]" /></Kbd>}</Button>)}</div>
      </> : <>
        {(!source || questions.length > 1) && <p>{t("answerAll")}</p>}
        {questions.map(q => {
          const draft = drafts.get(q.id) ?? emptyDraft;
          return <fieldset key={q.id} className={source ? "min-w-0 space-y-1.5" : "min-w-0 space-y-2"}>
            <legend data-i18n-preserve>{q.header && <span className="block text-xs font-medium text-secondary">{q.header}</span>}{q.prompt}</legend>
            {q.options?.map((option, index) => <Button key={option.id} onKeyDown={handleShortcut}
              aria-pressed={draft.selected.includes(option.id)} variant={draft.selected.includes(option.id) ? "ink" : "outline"}
              className="h-auto w-full justify-start whitespace-normal py-2 text-left" onClick={() => choose(q, option.id)}>
              {index < 9 && <span aria-hidden="true">{index + 1}.</span>}
              <span data-i18n-preserve>{option.label}{option.description && <span className="block font-normal">{option.description}</span>}</span>
            </Button>)}
            {!!q.options?.length && q.allowCustomInput && <Button variant="outline" onKeyDown={handleShortcut} aria-pressed={draft.custom}
              onClick={() => update(q.id, { custom: !draft.custom, ...(!q.multiSelect && { selected: [] }) })}>{t("customAnswer")}</Button>}
            {(!q.options?.length || draft.custom) && <input required={!draft.selected.length} aria-label={q.prompt} type={q.isSecret ? "password" : "text"}
              className="mt-1 block w-full rounded-sm border border-hairline bg-subtle px-2 py-1"
              value={draft.text} onChange={event => update(q.id, { text: event.target.value })} />}
          </fieldset>;
        })}
        <Button variant="outline" onKeyDown={handleShortcut} disabled={!Object.values(answers).every(value => typeof value === "string" ? value.trim() : value.length)}
          onClick={() => void submit({ kind: "user_input", answers })}>{t("submitAnswers")}</Button>
      </>}
      {error && <div role="alert" className="text-danger"><ThreadFailureMessage failure={error} /></div>}
    </fieldset>
  </Card>;
}
