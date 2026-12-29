import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";

export function ThreadLifecycleAction({ title, settled, disabled, blocked, onChange }: {
  title: string;
  settled: boolean;
  disabled: boolean;
  blocked: boolean;
  onChange: () => void;
}) {
  const { t } = useTranslation("workbench");
  const action = t(settled ? "unsettle" : "settle");
  const label = t("namedAction", { action, title });
  const unavailable = disabled || (!settled && blocked);
  const reason = !settled && blocked ? t("settleBlocked") : undefined;
  return <Tooltip side="bottom" align="end" disabled={unavailable}
    content={<span data-i18n-preserve className="max-w-[min(340px,calc(100vw-40px))] [overflow-wrap:anywhere]">{label}</span>}>
    <Button size="xs" aria-label={label} disabled={unavailable} title={reason} aria-description={reason}
      className="workspace-lifecycle @max-[356px]/thread-header:-mx-1.25 @max-[356px]/thread-header:px-1" onClick={onChange}>
      <span className="@max-[356px]/thread-header:hidden">{action}</span>
      <span className="hidden @max-[356px]/thread-header:inline">{t(settled ? "unsettleShort" : "settleShort")}</span>
    </Button>
  </Tooltip>;
}
