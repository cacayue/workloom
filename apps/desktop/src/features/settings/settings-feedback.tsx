import { create } from "zustand";
import { useTranslation } from "react-i18next";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { OutstandingChange } from "@/api/guarded-change";
import { ChangeDialog } from "@/features/settings/operation-outcome";

const useFailure = create<{ error: Error | null; revision: number }>(() => ({ error: null, revision: 0 }));

export function reportSettingFailure(error: Error) {
  useFailure.setState(state => ({ error, revision: state.revision + 1 }));
}

export function SettingsFeedback() {
  const { error, revision } = useFailure();
  const { t } = useTranslation("settings");
  if (!error) return null;
  if (error instanceof OutstandingChange) return <ChangeDialog key={revision} outcome={error} onDismiss={() => useFailure.setState({ error: null })} />;
  return <MessageDialog open title={t("title")} description={t("preferenceRejected")}
    closeLabel={t("close")} onClose={() => useFailure.setState({ error: null })} />;
}
