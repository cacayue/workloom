import { AlertCircle, Check, CircleStop, Clock, LoaderCircle, MessageCircle, Pause, ShieldCheck, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

const states = {
  running: [LoaderCircle, "progressActive", "text-sage motion-safe:animate-spin motion-safe:[animation-duration:1.25s]"],
  succeeded: [Check, "progressDone", "text-sage"],
  queued: [Clock, "queued", "text-muted"],
  held: [Pause, "phaseHeld", "text-muted"],
  stopping: [CircleStop, "stopping", "text-muted"],
  stopped: [CircleStop, "cancelled", "text-muted"],
  interrupted: [CircleStop, "hostRestartInterrupted", "text-amber"],
  offline: [WifiOff, "processDisconnected", "text-amber"],
  finalizing: [LoaderCircle, "taskProgressFinalizingNoPlan", "text-sage motion-safe:animate-spin motion-safe:[animation-duration:1.25s]"],
  phaseWaitingAnswer: [MessageCircle, "phaseWaitingAnswer", "text-amber"],
  phaseWaitingRequest: [MessageCircle, "phaseWaitingRequest", "text-amber"],
  phaseWaitingApproval: [ShieldCheck, "phaseWaitingApproval", "text-amber"],
  failed: [AlertCircle, "runFailed", "text-danger"],
} as const;

export function ProcessSummary({ state, elapsed }: { state: keyof typeof states; elapsed: ReactNode }) {
  const { t } = useTranslation("workbench");
  const [Icon, label, tone] = states[state];
  return (
    <>
      <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${tone}`} />
      <span className="min-w-0 truncate">{t(label)}</span>
      {elapsed != null && <span className="shrink-0 tabular-nums">· {elapsed}</span>}
    </>
  );
}
