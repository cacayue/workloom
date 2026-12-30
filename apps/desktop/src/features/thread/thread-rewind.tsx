import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Attempt, Run, ServerProvider, ThreadInput } from "@workloom/contracts";
import { api } from "@/api/orpc-client";
import { useDraftSaveError } from "./draft-persistence";
import { saveBeforeSend, updateThreadInput, useDraftStore, type ThreadInput as Draft } from "./draft-store";
import { queuedDocument } from "./reference-clipboard";
import { dismissResume } from "./resume-command";
import { RewindAction, type RewindBlockerInfo } from "./rewind-action";
import {
  clearRewindNotice,
  getInFlightSendCount,
  getRewindBlockerToken,
  locateRetryEntry,
  setRewindNotice,
  useInFlightSend,
} from "./rewind-notice";
import { hasDraftBody, type DraftContent } from "./send-draft";

function settleRewoundDraft(threadId: string, saved: DraftContent, sourceInputId: string): boolean {
  let keptInSaved = false;
  updateThreadInput(threadId, draft => {
    const target = draft.savedDrafts?.find(item => item === saved || item.sourceInputId === sourceInputId);
    if (!target) return draft;
    if (hasDraftBody(draft) || getRewindBlockerToken(draft, getInFlightSendCount(threadId))) {
      keptInSaved = true;
      return draft;
    }
    const remaining = draft.savedDrafts!.filter(item => item !== target);
    const next: Draft = {
      ...draft,
      prompt: target.prompt,
      attachments: target.attachments ?? [],
      chipDoc: target.chipDoc,
      crewMix: undefined,
    };
    if (remaining.length) next.savedDrafts = remaining;
    else delete next.savedDrafts;
    return next;
  });
  return keptInSaved;
}

export function ThreadRewind({ editLabel, input, run, attempts, providers, count, throughSeq }: {
  editLabel?: string | undefined;
  input: ThreadInput; run: Run; attempts: readonly Attempt[]; providers: readonly ServerProvider[];
  count: number; throughSeq: number;
}) {
  const { t } = useTranslation("workbench");
  const [pending, setPending] = useState(false);
  const confirmingRef = useRef(false);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.threads.rewind>>>();
  const { threadId } = input;
  const hasDraft = useDraftStore(state => hasDraftBody(state.threadInputs[threadId]));
  const inFlight = useInFlightSend(threadId);
  const draftBlockerToken = useDraftStore(state => getRewindBlockerToken(state.threadInputs[threadId], 0));
  const blockerToken = inFlight ? "sending" : draftBlockerToken;
  const first = attempts.find(a => a.dispatch.kind === "possiblyDelivered");
  const unsent = !first && count === 1 && run.status === "cancelled" && input.status === "cancelled" &&
    input.lastPreflightError?.code !== "Runtime:OutcomeUnknown";
  if (!unsent && (!first || first.native.kind !== "terminal" ||
    !providers.some(p => p.instanceId === first.instanceId && p.driver === "codex" && p.enabled && p.installed))) return null;

  const blocker: RewindBlockerInfo | undefined = blockerToken === "unknown"
    ? { kind: "unknown", reason: t("rewindBlockedUnknown") }
    : blockerToken === "sending"
      ? { kind: "sending", reason: t("rewindBlockedSending") }
      : blockerToken?.startsWith("retry:")
        ? (() => {
          const retryInputId = blockerToken.slice("retry:".length);
          return {
            kind: "retry",
            reason: t("rewindBlockedRetry"),
            locateLabel: t("rewindLocateRetry"),
            onLocate: () => { locateRetryEntry(retryInputId); },
          };
        })()
        : undefined;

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
  async function confirm(files: boolean): Promise<boolean> {
    const latestDraft = useDraftStore.getState().threadInputs[threadId];
    if (confirmingRef.current || pending || getRewindBlockerToken(latestDraft, getInFlightSendCount(threadId)) ||
      (!unsent && preview?.kind !== "ready")) return false;
    const existing = latestDraft?.savedDrafts?.find(item => item.sourceInputId === input.id);
    if (existing && useDraftSaveError.getState() === "unsaved") {
      setError(t("rewindSaveFailed"));
      return false;
    }
    const staged = !existing;
    const chipDoc = queuedDocument(input.prompt, input.references, input.executionMentions, input.promptFragments);
    const saved: DraftContent = existing ?? {
      sourceInputId: input.id,
      prompt: input.prompt,
      attachments: [...input.attachments],
      ...(chipDoc && { chipDoc }),
    };
    // Stage the original once before the Host can remove it, even if this tab closes mid-request.
    if (staged && !saveBeforeSend(() => updateThreadInput(threadId, draft => ({
      ...draft,
      savedDrafts: [saved, ...(draft.savedDrafts ?? []).filter(item => item.sourceInputId !== input.id)],
    })))) {
      setError(t("rewindSaveFailed"));
      return false;
    }
    confirmingRef.current = true;
    setPending(true);
    setError(undefined);
    try {
      const result = await api.threads.rewind({ params, body: { throughSeq,
        mode: unsent ? "unsent" : files ? "files" : "conversation", ...(files && { files: preview?.files ?? [] }) } });
      if (result.kind === "blocked") {
        // Only remove a copy created by this call; preserve any prior recovery copy reused across retries.
        if (staged) {
          updateThreadInput(threadId, draft => {
            const remaining = draft.savedDrafts?.filter(item => item !== saved) ?? [];
            if (remaining.length === (draft.savedDrafts?.length ?? 0)) return draft;
            const next = { ...draft };
            if (remaining.length) next.savedDrafts = remaining;
            else delete next.savedDrafts;
            return next;
          });
        }
        setError(t("rewindBlocked"));
        return false;
      }
      dismissResume(threadId);
      const keptInSaved = settleRewoundDraft(threadId, saved, input.id);
      if (result.kind === "files_failed") {
        setRewindNotice(threadId, {
          kind: "files_failed",
          saved: keptInSaved,
          ...(keptInSaved && { sourceInputId: input.id }),
        });
      } else if (keptInSaved) {
        setRewindNotice(threadId, {
          kind: "saved",
          sourceInputId: input.id,
        });
      } else {
        clearRewindNotice(threadId);
        requestAnimationFrame(() => {
          const editor = document.getElementById("message-input");
          if (editor?.isConnected && (document.activeElement === document.body || !document.activeElement)) {
            editor.focus();
          }
        });
      }
      return true;
    } catch {
      // Unknown outcome: keep the recovery copy in savedDrafts and never report success.
      setError(t("rewindBlocked"));
      return false;
    } finally {
      confirmingRef.current = false;
      setPending(false);
    }
  }
  const conflict = preview?.conflict ? t("rewindConflict") : !preview && !error ? t("rewindChecking") : undefined;
  const action = (
    <RewindAction editLabel={editLabel} prompt={input.prompt} hasDraft={hasDraft} pending={pending} blocker={blocker}
      confirmDisabled={!unsent && preview?.kind !== "ready"} {...error && { error }}
      target={unsent ? { kind: "unsent" } : { kind: "executed", count, files: preview?.files ?? [], ...conflict && { conflict } }}
      onPreview={() => void inspect()} onConfirm={files => confirm(files)} />
  );
  if (editLabel) return action;
  return <div className="flex flex-wrap items-center justify-end gap-2">{action}</div>;
}
