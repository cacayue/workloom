import { MaterialPortal } from "@/components/ui/material-portal";
import { Popover } from "@base-ui/react/popover";
import type { Attempt, GitRefVerificationResult, Run, RunDetailsPage } from "@workloom/contracts";
import { Ellipsis } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { CopyText } from "./code-block";
import { GitRefVerifyDialog } from "./git-ref-verification-action";
import { clock, facts } from "./run-evidence";
import { InspectionAction } from "./run-inspection";

export function RunReviewActions({ run, title, status, duration, model, page, visible = true, threadId, attempts, disconnected = false, onGitRefVerified }: {
  run: Run; title: string; status: string; duration?: string | undefined; model?: string | undefined;
  page?: RunDetailsPage | undefined; visible?: boolean;
  threadId?: string | undefined;
  attempts?: readonly Attempt[] | undefined;
  disconnected?: boolean;
  onGitRefVerified?: ((result: GitRefVerificationResult) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const trigger = useRef<HTMLButtonElement>(null);
  const openingInspection = useRef(false);
  const [open, setOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const canVerifyGitRef = Boolean(threadId && attempts && attempts.length > 0 && onGitRefVerified);
  const diagnostics = [
    [t("reviewRunId"), run.id], [t("reviewInputId"), run.inputId], [t("reviewModel"), model],
    [t("reviewCreated"), clock(run.createdAt)], [t("reviewDirectory"), run.firstContext?.checkout?.root],
    [t("reviewBranch"), run.firstContext?.checkout?.branch],
    ...(page ? facts(page, "attempt").map(item => [t("reviewAttemptId"), item.id]) : []),
  ].filter(([, value]) => value != null);
  const diagnosticText = diagnostics.map(([label, value]) => label + ": " + value).join("\n");
  return <>
    <Popover.Root open={visible && open} onOpenChange={next => {
      if (next) openingInspection.current = false;
      setOpen(next);
    }}>
      <Popover.Trigger ref={trigger} render={<Button size="iconSm" aria-label={t("reviewMoreActions")} />}>
        <Ellipsis aria-hidden="true" />
      </Popover.Trigger>
      <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner align="end" sideOffset={6} className="z-50">
          <Popover.Popup finalFocus={() => !openingInspection.current}
            className={popoverSurfaceClass("workspace-run-actions w-72 max-w-[90vw] space-y-1 p-2 text-body")}>
            <div><CopyText text={[title, status, duration, model].filter(Boolean).join(" · ")} label={t("reviewCopySummary")} showLabel /></div>
            <div><CopyText text={diagnosticText} label={t("reviewCopyDiagnostics")} showLabel /></div>
            {canVerifyGitRef && (
              <div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  disabled={disconnected}
                  onClick={() => {
                    openingInspection.current = true;
                    setOpen(false);
                    setVerifyOpen(true);
                  }}
                >
                  {t("gitRefVerifyAction")}
                </Button>
              </div>
            )}
            <details className="max-h-64 overflow-auto border-t border-hairline p-2">
              <summary className="cursor-pointer">{t("reviewDiagnostics")}</summary>
              <div className="mt-2"><InspectionAction target={{ by: "run", id: run.id }} returnToReview returnFocusRef={trigger} onInspect={() => {
                openingInspection.current = true;
                setOpen(false);
              }} /></div>
              {diagnostics.map(([label, value], index) => <p className="mt-2 break-all text-meta" key={index}>
                <span className="block text-secondary">{label}</span><code>{value}</code></p>)}
              {page?.gaps.includes("measurement_disabled") && <p>{t("reviewMeasurementOff")}</p>}
            </details>
          </Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>
    </Popover.Root>
    {canVerifyGitRef && threadId && attempts && onGitRefVerified && (
      <GitRefVerifyDialog
        open={verifyOpen}
        onOpenChange={setVerifyOpen}
        threadId={threadId}
        run={run}
        attempts={attempts}
        visible={visible}
        returnFocusRef={trigger}
        onVerified={onGitRefVerified}
      />
    )}
  </>;
}
