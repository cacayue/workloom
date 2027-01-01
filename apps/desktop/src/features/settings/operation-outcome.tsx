import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageDialog } from "@/components/ui/action-dialogs";
import type { OutstandingChange } from "@/api/guarded-change";

export function ChangeDialog({ outcome, onMatch, onDismiss }: { outcome: OutstandingChange; onMatch?: () => void; onDismiss?: () => void }) {
  const { t } = useTranslation("workbench");
  const [previous, remember] = useState(outcome);
  const [open, show] = useState(true);
  const [status, set] = useState<"idle" | "reading" | "matched" | "failed" | "waiting">("idle");
  if (previous !== outcome) {
    remember(outcome);
    show(true);
    set("idle");
  }
  async function check() {
    set("reading");
    try {
      const matched = await outcome.check();
      set(matched ? "matched" : "waiting");
      if (matched) onMatch?.();
    } catch { set("failed"); }
  }
  return <MessageDialog open={open} title={t(status === "matched" ? "operationMatched" : "operationPending")}
    description={[outcome.subject, status === "matched" ? "" : t("operationCheck")].join(" ")}
    pending={status === "reading"} closeLabel={t("outcomeClose")} onClose={() => { show(false); onDismiss?.(); }}
    {...(status !== "matched" && { primaryAction: { label: t("outcomeCheck"), onClick: () => void check() } })}
    {...(status === "failed" || status === "waiting" ? { error: t(status === "failed" ? "operationReadFailed" : "outcomeNoUpdate") } : {})} />;
}
