import { useTranslation } from "react-i18next";

export function useUnknownProjectLabel(read: boolean, failed: boolean, waiting: boolean) {
  const { t } = useTranslation("workbench");
  if (read) return t("projectMissing");
  if (failed) return t("projectsReadError");
  return waiting ? t("projectsLoading") : "";
}
