import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Attempt, Run, ServerProvider, ThreadInput } from "@workloom/contracts";
import { api } from "@/api/orpc-client";
import { saveBeforeSend, updateThreadInput, useDraftStore, type ThreadInput as Draft } from "./draft-store";
import { queuedDocument } from "./reference-clipboard";
import { dismissResume } from "./resume-command";
import { RewindAction } from "./rewind-action";

function occupied(draft?: Draft) {
  return !!(draft?.prompt || draft?.attachments?.length || draft?.pendingCommand || draft?.commandId ||
    draft?.pendingMessage || draft?.pendingRetries && Object.keys(draft.pendingRetries).length);
}

export function ThreadRewind({ input, run, attempts, providers, count, throughSeq }: {
  input: ThreadInput; run: Run; attempts: readonly Attempt[]; providers: readonly ServerProvider[];
  count: number; throughSeq: number;
}) {
  const { t } = useTranslation("workbench");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.threads.rewind>>>();
  const { threadId } = input;
  const hasDraft = useDraftStore(state => occupied(state.threadInputs[threadId]));
  const first = attempts.find(a => a.dispatch.kind === "possiblyDelivered");
  const unsent = !first && count === 1 && run.status === "cancelled" && input.status === "cancelled" &&
    input.lastPreflightError?.code !== "Runtime:OutcomeUnknown";
  if (!unsent && (!first || first.native.kind !== "terminal" ||
    !providers.some(p => p.instanceId === first.instanceId && p.driver === "codex" && p.enabled && p.installed))) return null;
  const params = { threadId, runId: run.id };
  async function inspect() {
    setPreview(undefined);
    setError(undefined);
    try {
      const result = await api.threads.rewind({ params, body: { throughSeq, mode: "preview" } });
      setPreview(result);
      if (result.kind !== "ready") setError(t("rewindBlocked"));
    } catch { setError(t("rewindBlocked")); }
  }
  async function confirm(files: boolean) {
    if ((!unsent && preview?.kind !== "ready") || pending || occupied(useDraftStore.getState().threadInputs[threadId])) return;
    const saved = { prompt: input.prompt, attachments: [...input.attachments],
      chipDoc: queuedDocument(input.prompt, input.references, input.executionMentions, input.promptFragments) };
    // Stage the original before the Host can remove it, even if this tab closes mid-request.
    if (!saveBeforeSend(() => updateThreadInput(threadId, draft => ({
      ...draft, savedDrafts: [saved, ...draft.savedDrafts ?? []],
    })))) return;
    setPending(true);
    setError(undefined);
    try {
      const result = await api.threads.rewind({ params, body: { throughSeq,
        mode: unsent ? "unsent" : files ? "files" : "conversation", ...(files && { files: preview?.files ?? [] }) } });
      if (result.kind === "blocked") {
        updateThreadInput(threadId, draft => ({ ...draft, savedDrafts: draft.savedDrafts?.filter(item => item !== saved) ?? [] }));
        setError(t("rewindBlocked"));
        return;
      }
      dismissResume(threadId);
      updateThreadInput(threadId, draft => occupied(draft) || !draft.savedDrafts?.includes(saved) ? draft :
        { ...draft, ...saved, savedDrafts: draft.savedDrafts.filter(item => item !== saved) });
      if (result.kind === "files_failed") window.alert(t("rewindPartial"));
    } catch { setError(t("rewindBlocked")); }
    finally { setPending(false); }
  }
  const conflict = preview?.conflict ? t("rewindConflict") : !preview && !error ? t("rewindChecking") : undefined;
  return <div className="flex justify-end">
    <RewindAction prompt={input.prompt} hasDraft={hasDraft} pending={pending} confirmDisabled={!unsent && preview?.kind !== "ready"} {...error && { error }}
      target={unsent ? { kind: "unsent" } : { kind: "executed", count, files: preview?.files ?? [], ...conflict && { conflict } }}
      onPreview={() => void inspect()} onConfirm={files => void confirm(files)} />
  </div>;
}
