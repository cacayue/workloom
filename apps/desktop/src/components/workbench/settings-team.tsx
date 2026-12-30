import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { presetsApi } from "@/features/thread/api";
import { useModelPreferences } from "./model-preferences-context";
import { TeamDefaultRow } from "./team-picker";

export function SettingsTeam({ projectId, groupReset }: { projectId: string | null; groupReset?: boolean }) {
  const { teams } = useModelPreferences();
  const { t } = useTranslation("workbench");
  const query = useQuery({
    queryKey: ["execution-presets", "catalog", projectId],
    queryFn: ({ signal }) => presetsApi.getCatalog(projectId, signal),
    enabled: !!teams,
    staleTime: 10_000,
  });
  if (!teams) return null;
  if (query.isError) return <Button variant="ghost" onClick={() => void query.refetch()}>{t("teamRetry")}</Button>;
  if (!query.data) return <output className="block py-3">{t("teamLoading")}</output>;
  return <TeamDefaultRow groupReset={!!groupReset} project={!!projectId} crews={query.data.crews} global={teams.global}
    value={projectId ? teams.projects[projectId] : teams.global} update={value => teams.change(projectId, value)}/>;
}
