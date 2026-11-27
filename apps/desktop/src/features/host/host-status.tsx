import { useQuery } from "@tanstack/react-query";
import { healthQueryOptions } from "@/features/host/api";
import { StatusDot } from "@/components/ui/badge";

export function HostStatus({ live = true }: { readonly live?: boolean }) {
  const health = useQuery({ ...healthQueryOptions(), refetchInterval: 30000 });
  const ok = !health.error && health.data?.status === "ok";
  return (
    <span role={live ? "status" : undefined} className="inline-flex items-center gap-2 text-xs text-secondary">
      <StatusDot tone={health.isPending ? "muted" : ok ? "sage" : "danger"} pulse={health.isPending} />
      {health.isPending ? "正在检查 Host" : ok ? "Host 可用" : "Host 不可用"}
    </span>
  );
}
