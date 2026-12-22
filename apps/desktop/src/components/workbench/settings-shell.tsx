import { useTranslation } from "react-i18next";
import { Dialog } from "@/components/ui/dialog";
import { SettingsFocus, type SettingsViewProps } from "./settings-focus";

export interface SettingsModalProps extends SettingsViewProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function SettingsModal({ open, onOpenChange, ...viewProps }: SettingsModalProps) {
  const { t } = useTranslation("settings");
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      chrome="settings"
      title={t("title")}
      description={t("description")}
      closeLabel={t("close")}
    >
      <SettingsFocus {...viewProps} />
    </Dialog>
  );
}
