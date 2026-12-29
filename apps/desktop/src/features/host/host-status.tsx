import { useTranslation } from "react-i18next";
import { useHostStatus } from "@/features/host/api";
import { StatusDot } from "@/components/ui/badge";

export function HostStatus({ live = true }: { readonly live?: boolean }) {
  const { t } = useTranslation("workbench");
  const status = useHostStatus();
  return (
    <span role={live ? "status" : undefined} className="inline-flex items-center gap-2 text-xs text-secondary">
      <StatusDot tone={status === "checking" ? "muted" : status === "online" ? "sage" : "danger"} pulse={status === "checking"} />
      {t(status)}
    </span>
  );
}
