import { useLayoutEffect, useRef, useState } from "react";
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

interface RewindTarget {
  threadId: string;
  runId: string;
  throughSeq: number;
}

// All rewinds at one thread revision overlap: each removes the tail.
// The Host commits only while its transactional highWater equals throughSeq.
function readGuard(key: string, threadId: string): RewindTarget | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const guard = JSON.parse(raw);
  if (guard?.threadId !== threadId || typeof guard.runId !== "string" || !guard.runId ||
    !Number.isSafeInteger(guard.throughSeq) || guard.throughSeq < 0) throw new Error("Invalid rewind guard");
  return guard;
}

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
  const [failure, setFailure] = useState<"rewindSaveFailed" | "rewindBlocked" | "rewindPreviewFailed">();
  const previewId = useRef(0);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.threads.rewind>>>();
  const { threadId } = input;
  const guardKey = "workloom:rewind:" + threadId;
  const [completed, setCompleted] = useState(false);
  const [unknown, setUnknown] = useState(() => {
    try { return (readGuard(guardKey, threadId)?.throughSeq ?? -1) >= throughSeq; }
    catch { return false; } // The mandatory write gate below fails closed.
  });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const error = unknown ? t("rewindUnknown") : failure && t(failure);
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
    const id = ++previewId.current;
    setPreview(undefined);
    setFailure(undefined);
    try {
      const result = await api.threads.rewind({ params, body: { throughSeq, mode: "preview" } });
      if (id !== previewId.current) return;
      setPreview(result);
      if (result.kind === "blocked") setFailure("rewindBlocked");
    } catch { if (id === previewId.current) setFailure("rewindPreviewFailed"); }
  }
  function stageDraft() {
    const latestDraft = useDraftStore.getState().threadInputs[threadId];
    if (getRewindBlockerToken(latestDraft, getInFlightSendCount(threadId))) return;
    const existing = latestDraft?.savedDrafts?.find(item => item.sourceInputId === input.id);
    if (existing && useDraftSaveError.getState() === "unsaved") {
      setFailure("rewindSaveFailed");
      return;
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
      setFailure("rewindSaveFailed");
      return;
    }
    return { staged, saved };
  }

  async function confirm(files: boolean): Promise<boolean> {
    if (completed || unknown || confirmingRef.current || pending || (!unsent && preview?.kind !== "ready")) return false;
    confirmingRef.current = true;
    setPending(true);
    setFailure(undefined);
    const identity = JSON.stringify({ ...params, throughSeq, sourceInputId: input.id, files });
    let sent = false;
    try {
      const reservation = await navigator.locks.request(guardKey, async () => {
        const prior = readGuard(guardKey, threadId);
        if (prior) {
          if (prior.throughSeq >= throughSeq) {
            setUnknown(true);
            return;
          }
          // A ready preview or a still-present run cannot rule out late delivery.
          const snapshot = await api.threads.snapshot({ params: { threadId },
            query: { includeHistory: "false", includeInputs: "false" } }).catch(() => null);
          if (snapshot?.thread.id !== threadId || snapshot.throughSeq !== throughSeq) {
            setFailure("rewindBlocked");
            return;
          }
        }
        if (!mounted.current) return;
        localStorage.setItem(guardKey, identity);
        if (localStorage.getItem(guardKey) !== identity) throw new Error("Rewind guard not saved");
        const restore = () => {
          if (prior) localStorage.setItem(guardKey, JSON.stringify(prior));
          else localStorage.removeItem(guardKey);
        };
        const draft = stageDraft();
        if (!draft) {
          restore();
          return;
        }
        return { ...draft, restore };
      });
      if (!reservation) return false;
      const { staged, saved, restore } = reservation;
      sent = true;
      const result = await api.threads.rewind({ params, body: { throughSeq,
        mode: unsent ? "unsent" : files ? "files" : "conversation", ...(files && { files: preview?.files ?? [] }) } });
      // A late reply must not remove another revision's guard or settle its draft.
      if (localStorage.getItem(guardKey) !== identity) return false;
      if (result.kind === "blocked") {
        await navigator.locks.request(guardKey, () => {
          if (localStorage.getItem(guardKey) !== identity) return;
          restore();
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
        });
        setPreview(undefined);
        setFailure("rewindBlocked");
        return false;
      }
      if (result.kind !== "done" && result.kind !== "files_failed") throw new Error("Unexpected rewind reply");
      // Keep the version fence even after confirmation. A storage failure cannot
      // turn a verified receipt back into an unknown write.
      const current = await navigator.locks.request(guardKey, () => {
        if (localStorage.getItem(guardKey) !== identity) return false;
        try { localStorage.setItem(guardKey, JSON.stringify({ ...params, throughSeq, settled: true })); }
        catch { /* The original guard still blocks a duplicate write. */ }
        return true;
      });
      if (!current) return false;
      setCompleted(true);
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
      if (!sent) {
        setFailure("rewindSaveFailed");
        return false;
      }
      try {
        if (localStorage.getItem(guardKey) !== identity) return false;
      } catch { /* Storage loss cannot establish the outcome. */ }
      setUnknown(true);
      // Unknown outcome: keep the recovery copy in savedDrafts and never report success.
      setPreview(undefined);
      setRewindNotice(threadId, { kind: "unknown", saved: true, sourceInputId: input.id });
      return true;
    } finally {
      confirmingRef.current = false;
      setPending(false);
    }
  }
  const conflict = preview?.conflict ? t("rewindConflict") : !preview && !error ? t("rewindChecking") : undefined;
  const action = (
    <RewindAction editLabel={editLabel} prompt={input.prompt} hasDraft={hasDraft} pending={pending} blocker={blocker}
      confirmDisabled={completed || unknown || (!unsent && preview?.kind !== "ready")}
      outcomeUnknown={unknown}
      {...error && { error }}
      target={unsent ? { kind: "unsent" } : { kind: "executed", count, files: preview?.files ?? [], ...conflict && { conflict } }}
      retryPreview={failure === "rewindPreviewFailed"} onDismissError={() => setFailure(undefined)}
      onPreview={() => void inspect()} onConfirm={files => confirm(files)} />
  );
  if (editLabel) return action;
  return <div className="flex flex-wrap items-center justify-end gap-2">{action}</div>;
}
