import { useTranslation } from "react-i18next";

export function useJobStatusLabels() {
  const { t } = useTranslation("workbench");
  return {
    completed: t("jobsCompleted"), ready: t("jobsReady"), running: t("jobsRunning"),
    failed: t("jobsFailed"), stopped: t("jobsStopped"), unknown: t("jobsUnknown"), starting: t("jobsStarting"),
  };
}
