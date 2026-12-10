import { type KeyboardEvent, useState } from "react";
import type { PendingRequest, ProviderUserInputQuestion, RuntimeRequestAnswer } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ThreadFailureMessage } from "./thread-failure-message";
import { toThreadFailure, type ThreadFailure } from "./thread-failure";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { threads } from "./api";

const labels = { accept: "approveOnce", acceptForSession: "approveSession", acceptAlways: "approveAlways", decline: "declineRequest", cancel: "cancelRequest" } as const;

type Draft = { selected: string[]; text: string; custom: boolean };
const emptyDraft: Draft = { selected: [], text: "", custom: false };

export function RuntimeRequestCard({ threadId, request, refresh }: { threadId: string; request: PendingRequest; refresh: (force: boolean) => void }) {
  const { t } = useTranslation("workbench");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ThreadFailure>();
  const [drafts, setDrafts] = useState(new Map<string, Draft>());
  const questions = request.kind === "user_input" ? request.questions : [];
  const shortcutQuestion = questions.find(q => q.options?.length);
  function update(id: string, patch: Partial<Draft>) {
    setDrafts(previous => new Map(previous).set(id, { ...emptyDraft, ...previous.get(id), ...patch }));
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
    if (busy || !request.attemptId) return;
    setBusy(true);
    setError(undefined);
    try {
      await threads.respondRequest(threadId, request.id, { ...body, attemptId: request.attemptId });
      refresh(true);
    } catch (cause) {
      setError(toThreadFailure("respondUnconfirmed", cause));
      setBusy(false);
    }
  }
  function handleShortcut(event: KeyboardEvent<HTMLButtonElement>) {
    if (busy || !shortcutQuestion || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      !/^[1-9]$/.test(event.key)) return;
    const option = shortcutQuestion.options?.[Number(event.key) - 1];
    if (option) { event.preventDefault(); choose(shortcutQuestion, option.id); }
  }
  return <Banner>
    <fieldset disabled={busy || !request.attemptId} className="min-w-0 space-y-2">
      <legend className="font-medium">{request.kind === "approval" ? t("approvalRequest") : t("answerRequest")}</legend>
      <p>{t("pendingRequestHint")}</p>
      {request.kind === "approval" ? <>
        <p data-i18n-preserve className="whitespace-pre-wrap">{request.prompt}</p>
        <div className="flex flex-wrap gap-2">{request.allowedDecisions.map(decision =>
          <Button key={decision} variant="outline" onClick={() => void submit({ kind: "approval", decision })}>{t(labels[decision])}</Button>)}</div>
      </> : <>
        <p>{t("answerAll")}</p>
        {questions.map(q => {
          const draft = drafts.get(q.id) ?? emptyDraft;
          return <fieldset key={q.id} className="min-w-0 space-y-2">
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
  </Banner>;
}
