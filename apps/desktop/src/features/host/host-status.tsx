import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { healthQueryOptions } from "@/features/host/api";
import { StatusDot } from "@/components/ui/badge";

export function HostStatus({ live = true }: { readonly live?: boolean }) {
  const { t } = useTranslation("workbench");
  const health = useQuery(healthQueryOptions());
  const ok = !health.error && health.data?.status === "ok";
  return (
    <span role={live ? "status" : undefined} className="inline-flex items-center gap-2 text-xs text-secondary">
      <StatusDot tone={health.isPending ? "muted" : ok ? "sage" : "danger"} pulse={health.isPending} />
      {health.isPending ? t("checking") : ok ? t("online") : t("offline")}
    </span>
  );
}
