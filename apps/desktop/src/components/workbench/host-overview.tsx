import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { healthQueryOptions } from "@/features/host/api";
import { providersQueryOptions } from "@/features/providers/api/queries";
import { DiagnosticError } from "./diagnostic-error";
import { Badge } from "../ui/badge";
import { HostStatus } from "@/features/host/host-status";
import { Banner } from "../ui/banner";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "../ui/card";

export function HostOverview() {
  const { t } = useTranslation("workbench");
  const health = useQuery(healthQueryOptions());
  const list = useQuery(providersQueryOptions());
  const items = list.data?.providers;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("hostTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <HostStatus live={false} />
        {health.error && <Banner role="alert" tone="danger"><DiagnosticError action="host" error={health.error} /></Banner>}
        {list.error && <Banner role="alert" tone="danger"><DiagnosticError action="providers" error={list.error} /></Banner>}
        {items && (
          <div className="flex flex-wrap gap-2">
            <Badge tone="sage">{t("ready", { count: items.filter((p) => p.status === "ready").length })}</Badge>
            <Badge tone="amber">{t("warning", { count: items.filter((p) => p.status === "warning").length })}</Badge>
            <Badge tone="danger">{t("failed", { count: items.filter((p) => p.status === "error").length })}</Badge>
            <Badge>{t("disabled", { count: items.filter((p) => p.status === "disabled").length })}</Badge>
          </div>
        )}
      </CardContent>
      <CardFooter>{items ? t("registered", { count: items.length }) : list.isPending ? t("loadingInstances") : t("unknownInstances")}</CardFooter>
    </Card>
  );
}
