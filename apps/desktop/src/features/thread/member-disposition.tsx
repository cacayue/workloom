import type { DelegationResultView } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";

export function MemberDisposition({ disposition }: {
  disposition: NonNullable<DelegationResultView["resultDisposition"]>;
}) {
  const { t } = useTranslation("workbench");
  return <div className="flex flex-wrap items-center gap-1.5 text-xs text-secondary">
    <span>{t("delegationDispositionHeading")}:</span>
    <Badge tone={disposition.disposition === "adopted" ? "sage" : disposition.disposition === "rejected" ? "danger" : "amber"}>
      {t(
        disposition.disposition === "adopted"
          ? "delegationDispositionAdopted"
          : disposition.disposition === "rejected"
            ? "delegationDispositionRejected"
            : "delegationDispositionPending",
      )}
    </Badge>
    {disposition.candidateRef && (
      <span data-i18n-preserve className="font-mono-code text-primary">{disposition.candidateRef}</span>
    )}
    {disposition.note && (
      <span data-i18n-preserve className="break-words">{disposition.note}</span>
    )}
  </div>;
}
