import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { updateThreadInput, withoutCommand } from "./draft-store";

interface RecoveryExitProps {
  threadId: string;
  commandId: string;
  disabled: boolean;
}

export function LeaveRecovery({ threadId, commandId, disabled }: RecoveryExitProps) {
  const { t } = useTranslation("workbench");
  return <details>
    <summary className="cursor-pointer">{t("inputLeaveRecovery")}</summary>
    <p>{t("inputLeaveWarning")}</p>
    <Button size="sm" disabled={disabled} onClick={event => {
      const editor = event.currentTarget.closest("article")?.querySelector<HTMLElement>("#message-input");
      updateThreadInput(threadId, input =>
        (input.pendingCommand?.commandId ?? input.commandId) === commandId ? withoutCommand(input) : input);
      editor?.focus();
    }}>{t("inputKeepDraft")}</Button>
  </details>;
}
