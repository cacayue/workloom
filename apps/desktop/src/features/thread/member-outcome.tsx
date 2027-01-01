import type { useMemberCancellation } from "./member-mutation";
import { useTranslation } from "react-i18next";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { OutcomeDialog } from "./pending-outcome";

export function MemberOutcome({ label, description, initialOpen, check, disabled, continueOriginal }: {
  label: string; description: string; initialOpen: boolean;
  check: () => unknown; disabled?: boolean;
  continueOriginal?: (() => Promise<void>) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const action = t("memberStopContinue");
  return <OutcomeDialog label={label} title={label} description={description} initialOpen={initialOpen}
    check={check} disabled={disabled} replay={continueOriginal && { run: continueOriginal,
      label: action, title: action, confirm: action, risk: t("memberStopRisk") }} />;
}

export function CancellationFeedback({ action, name }: {
  action: ReturnType<typeof useMemberCancellation>; name: string;
}) {
  const { t } = useTranslation("workbench");
  if (action.status === "sending") return null;
  if (action.status === "rejected" || action.status === "blocked") return (
    <MessageDialog open title={t("memberCancelRejected")}
      description={action.status === "blocked" ? t("memberMutationBlocked") : t("memberCancellationDenied", { name })}
      closeLabel={t("outcomeClose")} onClose={action.dismiss} />
  );
  return action.pending && action.check ? <MemberOutcome key={action.pending.id} initialOpen={action.status === "unknown"}
    label={t("memberCancelPending")} description={t("memberCheckTask", { name })} check={action.check} /> : null;
}
