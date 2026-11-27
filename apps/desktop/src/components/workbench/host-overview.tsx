import { useQuery } from "@tanstack/react-query";
import { healthQueryOptions } from "@/features/host/api";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { getApiErrorMessage } from "@/api/error-message";
import { Badge, StatusDot } from "../ui/badge";
import { Banner } from "../ui/banner";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "../ui/card";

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
export function HostOverview() {
  const health = useQuery(healthQueryOptions());
  const list = useQuery(providersQueryOptions());
  const items = list.data?.providers;
  return (
    <Card>
      <CardHeader>
        <CardTitle>本机 Host 诊断</CardTitle>
      </CardHeader>
      <CardContent>
        <HostStatus live={false} />
        {health.error && <Banner role="alert" tone="danger">{getApiErrorMessage(health.error, "Host 检查失败")}</Banner>}
        {list.error && <Banner role="alert" tone="danger">{getApiErrorMessage(list.error, "Provider 查询失败")}</Banner>}
        {items && (
          <div className="flex flex-wrap gap-2">
            <Badge tone="sage">就绪 {items.filter((p) => p.status === "ready").length}</Badge>
            <Badge tone="amber">警告 {items.filter((p) => p.status === "warning").length}</Badge>
            <Badge tone="danger">异常 {items.filter((p) => p.status === "error").length}</Badge>
            <Badge>禁用 {items.filter((p) => p.status === "disabled").length}</Badge>
          </div>
        )}
      </CardContent>
      <CardFooter>{items ? `已注册 ${items.length} 个 Provider 实例` : list.isPending ? "正在读取实例…" : "实例数未知"}</CardFooter>
    </Card>
  );
}
