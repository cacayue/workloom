import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { AttemptPlanHistory } from "@/features/thread/task-progress/attempt-plan-history";
import type { HistoryAttemptRecord } from "@/features/thread/task-progress/derive-task-progress";

export function HistoryAttemptsDialog({
  open,
  onOpenChange,
  attempts,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  attempts: readonly HistoryAttemptRecord[];
}) {
  const { t } = useTranslation("workbench");

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      chrome="centered"
      title={t("taskPlanHistoryTitle")}
    >
      <header className="flex items-center gap-2 border-b border-hairline px-4 py-3 text-sm">
        <h2 className="min-w-0 flex-1 truncate font-semibold text-primary">
          {t("taskPlanHistoryTitle")}
        </h2>
        <Button size="iconSm" aria-label={t("jobsClose")} onClick={() => onOpenChange(false)}>
          <X />
        </Button>
      </header>
      <div className="min-h-0 overflow-y-auto p-4 text-[13px]">
        <AttemptPlanHistory attempts={attempts} showTabs showMeta />
      </div>
    </Dialog>
  );
}
