import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { useTranslation } from "react-i18next";

export function ConversationLoading({ className }: { className?: string }) {
  const { t } = useTranslation("workbench");
  return <DelayedFeedback><output className={className}>{t("loading")}</output></DelayedFeedback>;
}
