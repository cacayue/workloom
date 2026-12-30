import type { ExecutionCounts, ExecutionOutcome, ExecutionToolRef } from "@workloom/contracts";
import { AlertCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  outcomeLabelText,
  outcomeReasonText,
  outcomeSourceText,
  outcomeStatusText,
  outcomeVerdictText,
  type RunExecutionOutcome,
} from "./execution-outcomes";
import { clock } from "./run-evidence";

export function ExecutionCountsLine({ counts, className }: { counts: ExecutionCounts; className?: string }) {
  const { t } = useTranslation("workbench");
  const hasAny =
    counts.toolCalls > 0 ||
    counts.blockedGoals > 0 ||
    counts.unverifiedGoals > 0 ||
    counts.failedCalls > 0 ||
    counts.declinedCalls > 0 ||
    counts.legacyCalls > 0 ||
    counts.legacyRecoveredCalls > 0 ||
    counts.unorderedImportCalls > 0;
  if (!hasAny) return null;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-secondary", className)}>
      {counts.blockedGoals > 0 && (
        <span className="text-danger">{t("outcomeBlockedCount", { count: counts.blockedGoals })}</span>
      )}
      {counts.unverifiedGoals > 0 && (
        <span className="text-amber">{t("outcomeUnverifiedCount", { count: counts.unverifiedGoals })}</span>
      )}
      {counts.toolCalls > 0 && <span>{t("reviewRecordedTools", { count: counts.toolCalls })}</span>}
      {counts.failedCalls > 0 && <span>{t("outcomeFailedCallsCount", { count: counts.failedCalls })}</span>}
      {counts.declinedCalls > 0 && <span>{t("outcomeDeclinedCallsCount", { count: counts.declinedCalls })}</span>}
      {counts.legacyCalls > 0 && (
        <span title={t("outcomeLegacyArchiveNote")}>{t("outcomeLegacyCallsCount", { count: counts.legacyCalls })}</span>
      )}
      {counts.legacyRecoveredCalls > 0 && (
        <span title={t("outcomeLegacyRecoveredNote")}>{t("outcomeLegacyRecoveredCount", { count: counts.legacyRecoveredCalls })}</span>
      )}
      {counts.unorderedImportCalls > 0 && (
        <span title={t("outcomeUnorderedImportNote")}>{t("outcomeUnorderedImportCount", { count: counts.unorderedImportCalls })}</span>
      )}
    </p>
  );
}

function outcomeTone(outcome: Pick<ExecutionOutcome, "status" | "retrying">) {
  if (outcome.status === "blocked") return "text-danger";
  if (outcome.status === "unverified") return "text-amber";
  if (outcome.status === "satisfied" && !outcome.retrying) return "text-sage";
  return "text-secondary";
}

function OutcomeItem({
  outcome,
  onLocateCall,
  highlightEvidenceId,
}: {
  outcome: ExecutionOutcome;
  onLocateCall?: ((ref: ExecutionToolRef, evidenceId?: string) => boolean) | undefined;
  highlightEvidenceId?: string | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [missing, setMissing] = useState(false);
  const containsHighlight = !!highlightEvidenceId && outcome.evidence.some(item => item.evidenceId === highlightEvidenceId);
  const highlightKey = containsHighlight ? highlightEvidenceId : "";
  const [toggled, setToggled] = useState<{ key: string; open: boolean }>();
  const open = toggled?.key === highlightKey ? toggled.open : containsHighlight;
  const highlightRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!containsHighlight) return;
    const frame = requestAnimationFrame(() => {
      const el = highlightRef.current;
      if (!el) return;
      el.scrollIntoView({ block: "nearest", behavior: "instant" });
      el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [containsHighlight, highlightEvidenceId]);
  const locate = (ref: ExecutionToolRef, evidenceId?: string) => {
    if (!onLocateCall) return;
    setMissing(!onLocateCall(ref, evidenceId));
  };
  const locationEvidenceId = outcome.location
    ? (outcome.evidence.findLast(item => item.calls.some(call =>
        call.attemptId === outcome.location!.attemptId &&
        call.providerTurnId === outcome.location!.providerTurnId &&
        (call.importBatch ?? null) === (outcome.location!.importBatch ?? null) &&
        call.toolCallId === outcome.location!.toolCallId,
      ))?.evidenceId ?? outcome.evidence.at(-1)?.evidenceId)
    : undefined;
  return (
    <li className="space-y-1 border-l border-hairline pl-2.5 text-meta">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {outcome.status === "blocked" && <AlertCircle aria-hidden className="size-3.5 shrink-0 text-danger" />}
        <span className={cn("font-medium", outcomeTone(outcome))}>{outcomeStatusText(outcome, t)}</span>
        <span className="text-primary">{outcomeLabelText(outcome.goal.label, t)}</span>
        <span className="text-secondary">{outcomeReasonText(outcome.reason, t)}</span>
        {outcome.location && onLocateCall && (
          <Button
            size="xs"
            variant="ghost"
            className="h-6 px-1.5 text-meta"
            onClick={() => locate(outcome.location!, locationEvidenceId)}
          >
            {t("outcomeLocateEvidence")}
          </Button>
        )}
      </div>
      {outcome.lastSatisfiedAt && (
        <p className="text-secondary">
          {t("outcomeLastSatisfied", { time: clock(outcome.lastSatisfiedAt) })}
        </p>
      )}
      {missing && <output className="block text-secondary">{t("outcomeDetailUnavailable")}</output>}
      {(outcome.evidence.length > 0 || outcome.recoveredCalls.length > 0) && (
        <details
          className="text-secondary"
          open={open}
          onToggle={event => setToggled({ key: highlightKey, open: event.currentTarget.open })}
        >
          <summary className="cursor-pointer select-none hover:text-primary">
            {t("outcomeEvidenceHeading")} · {outcome.evidence.length}
            {outcome.recoveredCalls.length > 0 && ` · ${t("outcomeRecoveredCallsHeading")} · ${outcome.recoveredCalls.length}`}
          </summary>
          <div className="mt-1 space-y-1.5 pl-2">
            {outcome.evidence.length > 0 && (
              <ol className="space-y-1">
                {outcome.evidence.map(item => {
                  const highlighted = item.evidenceId === highlightEvidenceId;
                  return (
                    <li
                      key={item.evidenceId}
                      ref={highlighted ? highlightRef : undefined}
                      tabIndex={highlighted ? -1 : undefined}
                      data-evidence-id={item.evidenceId}
                      data-highlighted={highlighted ? "true" : undefined}
                      className={cn(
                        "space-y-0.5 rounded-sm",
                        highlighted && "bg-subtle/80 px-2 py-1 ring-1 ring-inset ring-strong",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <time dateTime={item.at} className="font-mono">{clock(item.at)}</time>
                        <span>{outcomeVerdictText(item.verdict, t)}</span>
                        <span>{outcomeReasonText(item.reason, t)}</span>
                        <span className="text-muted">{outcomeSourceText(item.source, t)}</span>
                      </div>
                      {item.gitComparison && (
                        <p data-git-comparison="" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-secondary">
                          <span>{t("gitRefComparisonExpected")}: <code className="text-primary">{item.gitComparison.expected}</code></span>
                          <span>
                            {t("gitRefComparisonActual")}:{" "}
                            <code className={item.gitComparison.actual === item.gitComparison.expected ? "text-sage" : "text-danger"}>
                              {item.gitComparison.actual ?? t("gitRefComparisonMissing")}
                            </code>
                          </span>
                        </p>
                      )}
                      {item.calls.length > 0 && onLocateCall && (
                        <div className="flex flex-wrap gap-1">
                          {item.calls.map((ref, idx) => (
                            <Button
                              key={`${item.evidenceId}:${idx}`}
                              size="xs"
                              variant="ghost"
                              className="h-5 px-1 font-mono text-[11px]"
                              onClick={() => locate(ref, item.evidenceId)}
                            >
                              {t("outcomeLocateCall")} · {ref.toolCallId}
                            </Button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {outcome.recoveredCalls.length > 0 && (
              <div className="space-y-0.5 border-t border-hairline pt-1">
                <p>{t("outcomeRecoveredCallsHeading")}</p>
                <div className="flex flex-wrap gap-1">
                  {outcome.recoveredCalls.map((ref, idx) => (
                    onLocateCall ? (
                      <Button
                        key={`${ref.toolCallId}:${idx}`}
                        size="xs"
                        variant="ghost"
                        className="h-5 px-1 font-mono text-[11px]"
                        onClick={() => locate(ref, outcome.evidence.at(-1)?.evidenceId)}
                      >
                        {ref.toolCallId}
                      </Button>
                    ) : (
                      <code key={`${ref.toolCallId}:${idx}`} className="rounded-sm bg-subtle px-1 text-[11px]">
                        {ref.toolCallId}
                      </code>
                    )
                  ))}
                </div>
              </div>
            )}
          </div>
        </details>
      )}
    </li>
  );
}

export function ExecutionOutcomesSummary({
  runOutcome,
  onLocateCall,
  highlightEvidenceId,
  showCounts = true,
  className,
}: {
  runOutcome: RunExecutionOutcome;
  onLocateCall?: ((ref: ExecutionToolRef, evidenceId?: string) => boolean) | undefined;
  highlightEvidenceId?: string | undefined;
  showCounts?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("workbench");
  const { counts, outcomes } = runOutcome;
  const hasCounts = showCounts && (
    counts.toolCalls > 0 ||
    counts.blockedGoals > 0 ||
    counts.unverifiedGoals > 0 ||
    counts.failedCalls > 0 ||
    counts.declinedCalls > 0 ||
    counts.legacyCalls > 0 ||
    counts.legacyRecoveredCalls > 0 ||
    counts.unorderedImportCalls > 0
  );
  if (!hasCounts && !outcomes.length) return null;
  return (
    <section aria-label={t("outcomeSectionTitle")} className={cn("space-y-2", className)}>
      {showCounts && <ExecutionCountsLine counts={counts} />}
      {outcomes.length > 0 && (
        <ul className="space-y-1.5">
          {outcomes.map(outcome => (
            <OutcomeItem
              key={`${outcome.goal.goalId}:${outcome.goal.targetVersion}`}
              outcome={outcome}
              onLocateCall={onLocateCall}
              highlightEvidenceId={highlightEvidenceId}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
