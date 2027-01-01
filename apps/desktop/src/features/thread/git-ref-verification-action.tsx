import type {
  Attempt,
  GitRefVerificationResult,
  GitRefVerificationTarget,
  Run,
} from "@workloom/contracts";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { isAccessDenied } from "@/api/member-access";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { ChangeNotSent, OutstandingChange, guardedChange, pendingChange } from "@/api/guarded-change";
import { MemberOutcome } from "./member-outcome";
import { threads } from "./api";

type Verification = { attemptId: string; target: GitRefVerificationTarget; before: number };
const verificationKey = (thread: string, run: string) => "git-ref:" + JSON.stringify([thread, run]);
const describe = ({ target }: Verification) => target.ref + " · " + target.expectedCommit.slice(0, 12);

async function inspectVerification(threadId: string, runId: string, pending: Verification) {
  const signal = AbortSignal.timeout(10000);
  const page = await threads.executionOutcomes(threadId, runId, signal);
  if (!page || page.throughSeq < pending.before) return;
  const record = page.runs.find(row => row.runId === runId)?.outcomes.find(({ goal }) =>
    goal.kind === "git_ref_sync" && goal.scope.threadId === threadId && goal.scope.runId === runId &&
    goal.scope.attemptId === pending.attemptId && goal.targetKey === pending.target.targetKey);
  const started = record?.evidence.findLast(item => item.source === "trusted_host" &&
    item.recordedSeq > pending.before && item.reason === "retry_started");
  const evidence = started && record?.evidence.find(item => item.source === "trusted_host" &&
    item.order === started.order + 1 && item.verdict !== "retrying");
  if (record && evidence) {
    return { throughSeq: page.throughSeq, goalId: record.goal.goalId, evidenceId: evidence.evidenceId };
  }
  if (started) return;
  const current = await threads.previewGitRefVerification(threadId, runId, pending.attemptId, signal);
  if (current.targetKey === pending.target.targetKey) return;
  return "changed";
}

function restoreVerification(threadId: string, runId: string) {
  let original: string | undefined;
  let result: Awaited<ReturnType<typeof inspectVerification>>;
  try {
    const guard = pendingChange<Verification>(verificationKey(threadId, runId), item => {
      original = item.attemptId;
      return describe(item);
    }, async item => {
      result = await inspectVerification(threadId, runId, item);
      return result !== undefined;
    });
    if (!guard || !original) return;
    return { original, subject: guard.subject, check: async () => await guard.check() ? result : undefined };
  } catch { return undefined; }
}

type Phase =
  | { kind: "previewing" }
  | { kind: "ready"; target: GitRefVerificationTarget; conflict?: boolean }
  | { kind: "confirming"; target: GitRefVerificationTarget }
  | { kind: "error"; message: string; canRepreview: boolean; denied?: boolean };

function formatVerificationError(error: unknown, t: ReturnType<typeof useTranslation<"workbench">>["t"]): {
  message: string;
  canRepreview: boolean;
  denied?: boolean;
} {
  if (isAccessDenied(error)) {
    return { message: t("gitRefVerifyDenied"), canRepreview: false, denied: true };
  }
  if (error instanceof ApiClientError) {
    if (error.status === 404) {
      return { message: t("gitRefVerifyNotFound"), canRepreview: false };
    }
    if (error.status === 409) {
      const reasonCode = error.errorInfo.params?.reasonCode;
      if (reasonCode === "git_ref_local_target_required") {
        return { message: t("gitRefVerifyUnsupportedLocalOnly"), canRepreview: true };
      }
      if (error.errorInfo.code === "Runtime:WorktreeUnavailable") {
        return { message: t("gitRefVerifyUnavailableCheckout"), canRepreview: true };
      }
      return { message: t("gitRefVerifyConflict"), canRepreview: true };
    }
    return { message: t("gitRefVerifyFailed"), canRepreview: true };
  }
  return {
    message: t("gitRefVerifyFailed"),
    canRepreview: true,
  };
}

function GitRefVerifyBody({
  threadId,
  runId,
  attemptId,
  attemptOptions,
  onSelectAttempt,
  cancelRef,
  onBusyChange,
  onUnknown,
  onClose,
  onVerified,
}: {
  threadId: string;
  runId: string;
  attemptId: string;
  attemptOptions: readonly { value: string; label: string }[];
  onSelectAttempt: (id: string) => void;
  cancelRef: RefObject<HTMLButtonElement | null>;
  onBusyChange: (busy: boolean) => void;
  onUnknown: () => void;
  onClose: () => void;
  onVerified: (result: GitRefVerificationResult) => void;
}) {
  const { t } = useTranslation("workbench");
  const [phase, setPhase] = useState<Phase>({ kind: "previewing" });
  const abortRef = useRef<AbortController | null>(null);

  const abortActive = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const loadPreview = useCallback(async (conflict = false) => {
    if (!attemptId) {
      setPhase({ kind: "error", message: t("gitRefVerifyNotFound"), canRepreview: false });
      return;
    }
    abortActive();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ kind: "previewing" });
    try {
      const target = await threads.previewGitRefVerification(threadId, runId, attemptId, controller.signal);
      if (controller.signal.aborted) return;
      setPhase({ kind: "ready", target, ...(conflict && { conflict: true }) });
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase({ kind: "error", ...formatVerificationError(error, t) });
    }
  }, [abortActive, attemptId, runId, t, threadId]);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    void (async () => {
      if (!attemptId) {
        setPhase({ kind: "error", message: t("gitRefVerifyNotFound"), canRepreview: false });
        return;
      }
      try {
        const target = await threads.previewGitRefVerification(threadId, runId, attemptId, controller.signal);
        if (controller.signal.aborted) return;
        setPhase({ kind: "ready", target });
      } catch (error) {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", ...formatVerificationError(error, t) });
      }
    })();
    return () => {
      controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
    };
  }, [attemptId, runId, t, threadId]);

  const confirm = async () => {
    if (phase.kind !== "ready" || !attemptId) return;
    const key = verificationKey(threadId, runId);
    const submitted = phase.target;
    abortActive();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ kind: "confirming", target: submitted });
    onBusyChange(true);
    let operation: Verification | undefined;
    try {
      const baseline = await threads.executionOutcomes(threadId, runId, controller.signal);
      if (controller.signal.aborted) return;
      if (!baseline) {
        onBusyChange(false);
        setPhase({ kind: "error", message: t("gitRefVerifyNotFound"), canRepreview: false });
        return;
      }
      operation = { attemptId, target: submitted, before: baseline.throughSeq };
      const result = await guardedChange(key, operation, () => threads.verifyGitRef(
        threadId,
        runId,
        attemptId,
        {
          targetKey: submitted.targetKey,
          remote: submitted.remote,
          ref: submitted.ref,
          expectedCommit: submitted.expectedCommit,
          confirm: true,
        },
        controller.signal,
      ), describe, async item => !!await inspectVerification(threadId, runId, item));
      if (controller.signal.aborted) return;
      onBusyChange(false);
      onClose();
      onVerified(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      onBusyChange(false);
      if (error instanceof OutstandingChange) {
        onUnknown();
        return;
      }
      if (error instanceof ChangeNotSent) {
        setPhase({ kind: "error", message: t("operationNotSaved"), canRepreview: true });
        return;
      }
      if (operation && error instanceof ApiClientError && error.status === 409) {
        // Never resubmit a stale preview. Clear it and fetch a fresh preview requiring a new explicit confirm.
        const reasonCode = error.errorInfo.params?.reasonCode;
        if (reasonCode === "git_ref_local_target_required" || error.errorInfo.code === "Runtime:WorktreeUnavailable") {
          setPhase({ kind: "error", ...formatVerificationError(error, t) });
        } else {
          void loadPreview(true);
        }
        return;
      }
      setPhase({ kind: "error", ...formatVerificationError(error, t) });
    }
  };

  const busy = phase.kind === "confirming";

  return (
    <>
      {attemptOptions.length > 1 && (
        <div className="space-y-1">
          <label className="block text-meta text-secondary">{t("gitRefVerifyAttempt")}</label>
          <Select
            aria-label={t("gitRefVerifyAttempt")}
            value={attemptId}
            disabled={busy}
            options={attemptOptions}
            onValueChange={next => {
              if (next && next !== attemptId) onSelectAttempt(next);
            }}
          />
        </div>
      )}

      {phase.kind === "previewing" && (
        <output className="block text-meta text-secondary">{t("gitRefVerifyLoading")}</output>
      )}

      {(phase.kind === "ready" || phase.kind === "confirming") && (
        <div className="space-y-2 text-xs">
          {phase.kind === "ready" && phase.conflict && (
            <p role="alert" className="rounded-sm bg-amber-soft/50 px-2.5 py-1.5 text-amber">
              {t("gitRefVerifyConflict")}
            </p>
          )}
          <dl className="space-y-1.5 rounded-md border border-hairline bg-subtle p-3">
            <div>
              <dt className="text-secondary">{t("gitRefVerifyRemote")}</dt>
              <dd className="font-mono-code text-primary">{phase.target.remote}</dd>
            </div>
            <div>
              <dt className="text-secondary">{t("gitRefVerifyRef")}</dt>
              <dd className="break-all font-mono-code text-primary">{phase.target.ref}</dd>
            </div>
            <div>
              <dt className="text-secondary">{t("gitRefVerifyExpectedHead")}</dt>
              <dd className="break-all font-mono-code text-primary">{phase.target.expectedCommit}</dd>
            </div>
          </dl>
          <p className="text-meta text-secondary">{t("gitRefVerifyHeadHint")}</p>
          <p className="text-meta text-secondary">{t("gitRefVerifyNoRecoveredHint")}</p>
        </div>
      )}

      {phase.kind === "error" && (
        <p role="alert" className="break-words rounded-sm bg-danger-soft/40 px-2.5 py-2 text-xs text-danger">
          {phase.message}
        </p>
      )}

      <footer className="flex flex-wrap justify-end gap-2">
        <Button ref={cancelRef} size="sm" disabled={busy} onClick={onClose}>
          {t("gitRefVerifyCancel")}
        </Button>
        {phase.kind === "error" && phase.canRepreview && !phase.denied && (
          <Button size="sm" variant="outline" onClick={() => void loadPreview()}>
            {t("gitRefVerifyRepreview")}
          </Button>
        )}
        {(phase.kind === "ready" || phase.kind === "confirming") && (
          <Button size="sm" variant="ink" disabled={busy} onClick={() => void confirm()}>
            {t(busy ? "gitRefVerifyConfirming" : "gitRefVerifyConfirm")}
          </Button>
        )}
      </footer>
    </>
  );
}

export function GitRefVerifyDialog({
  open,
  onOpenChange,
  threadId,
  run,
  attempts,
  visible = true,
  returnFocusRef,
  onVerified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  threadId: string;
  run: Run;
  attempts: readonly Attempt[];
  visible?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null> | undefined;
  onVerified: (result: GitRefVerificationResult) => void;
}) {
  const { t } = useTranslation("workbench");
  const eligible = attempts.filter(item => item.dispatch.kind === "possiblyDelivered");
  const pool = eligible.length ? eligible : attempts;
  const defaultAttemptId = pool.at(-1)?.id ?? "";
  const [selectedAttemptId, setSelectedAttemptId] = useState(defaultAttemptId);
  const [busy, setBusy] = useState(false);
  const effectiveAttemptId = pool.some(item => item.id === selectedAttemptId)
    ? selectedAttemptId
    : defaultAttemptId;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const key = verificationKey(threadId, run.id);
  const [unknown, showUnknown] = useState(false);
  const [, refresh] = useState(0);
  const shown = open && visible;
  const pending = !busy && restoreVerification(threadId, run.id);
  if (pending) {
    if (!visible || !attempts.some(item => item.id === pending.original)) return null;
    return <MemberOutcome key={key + open} initialOpen={unknown || open} label={t("gitWriteUnknown")}
      description={pending.subject + " — " + t("gitCheckOnly")} check={async () => {
        const result = await pending.check();
        if (!result) return;
        showUnknown(false);
        refresh(value => value + 1);
        if (result === "changed") {
          setSelectedAttemptId(pending.original);
          onOpenChange(true);
        } else {
          onOpenChange(false);
          onVerified(result);
        }
      }} />;
  }

  const attemptOptions = pool.map(item => ({
    value: item.id,
    label: item.id,
  }));

  return (
    <Dialog
      open={shown}
      onOpenChange={next => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
      dismissDisabled={busy}
      initialFocus={cancelRef}
      finalFocus={returnFocusRef ? () => returnFocusRef.current : true}
      title={t("gitRefVerifyTitle")}
      closeLabel={t("gitRefVerifyClose")}
      description={t("gitRefVerifyDescription")}
      size="sm"
    >
      {shown && (
        <GitRefVerifyBody
          key={`${threadId}:${run.id}:${effectiveAttemptId}`}
          threadId={threadId}
          runId={run.id}
          attemptId={effectiveAttemptId}
          attemptOptions={attemptOptions}
          onSelectAttempt={setSelectedAttemptId}
          cancelRef={cancelRef}
          onBusyChange={setBusy}
          onUnknown={() => { showUnknown(true); onOpenChange(false); }}
          onClose={() => onOpenChange(false)}
          onVerified={onVerified}
        />
      )}
    </Dialog>
  );
}
