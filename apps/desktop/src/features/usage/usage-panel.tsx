import type { UsageSummaryResponse } from "@workloom/contracts";
import { X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { type UsageControls, UsagePanelBody, UsageReadings, type UsageView } from "./usage-panel-body";

export type { UsageFilter } from "./usage-panel-body";

type Props = UsageControls & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: UsageSummaryResponse | undefined;
  failed: boolean;
  initialView?: UsageView;
};

export function UsagePanel({ open, onOpenChange, data, failed, initialView = "totalTokens", ...controls }: Props) {
  const { t } = useTranslation("workbench");
  const [view, setView] = useState(initialView);
  return <Dialog open={open} onOpenChange={onOpenChange} title={t("usageTitle")} size="xl" chrome="settings">
    <UsagePanelBody {...controls} view={view} onViewChange={setView}
      close={<DialogClose render={<Button size="iconSm" aria-label={t("usageClose")}><X /></Button>} />}
      error={failed ? t(data ? "usageRefreshFail" : "usageFail") : undefined}>
      <UsageReadings data={data} view={view} failed={failed} />
    </UsagePanelBody>
  </Dialog>;
}
