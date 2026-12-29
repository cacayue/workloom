import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import type { AgentPresetSummary, Crew, CrewSummary } from "@workloom/contracts";
import { Check, ChevronDown, Plus, RotateCcw, Settings2, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { presetsApi } from "@/features/thread/api";

type Status = "loading" | "error" | "ready";
type Catalog = {
  crews: readonly CrewSummary[];
  projectId: string | null;
  presets: readonly AgentPresetSummary[];
  teams?: readonly Crew[];
};

export function TeamPicker({ crews, projectId, current, defaults, onChoose, onManage, onSettings,
  initialOpen = false, presets, teams, status, retry }: Catalog & {
  current: string | null;
  defaults: string | null;
  onChoose: (id: string | null) => void;
  onManage: (view: "list" | "crew-editor") => void;
  onSettings: () => void;
  initialOpen?: boolean;
  status: Status;
  retry: () => void;
}) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(initialOpen);
  const members = useQuery({
    queryKey: ["execution-presets", "members", projectId],
    queryFn: ({ signal }) => presetsApi.listCrews(projectId, signal),
    enabled: open && !teams && status === "ready" && crews.length > 0,
    staleTime: 10_000, retry: false,
  });
  const names = new Map(presets.map(item => [item.id, item.name]));
  const groups = new Map((teams ?? members.data)?.map(item => [item.id, item.presetIds]));
  const selected = crews.find(item => item.id === current);
  const missing = current !== null && status === "ready" && (!selected || !!selected.invalidPresetIds?.length);
  const label = missing ? t("teamMissing") : selected?.name ?? t("teamShort");
  function choose(value: string | null) {
    onChoose(value);
    setOpen(false);
  }
  function manage(view: "list" | "crew-editor") {
    setOpen(false);
    onManage(view);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger id="composer-team-trigger" aria-label={t("teamSelect", { name: label })} title={label}
        render={<Button size="sm" variant="ghost" className="h-8 min-w-0 max-w-[min(220px,55vw)] rounded-full"/>}>
        <Users className="size-4"/><span className="truncate">{label}</span><ChevronDown className="size-3"/>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" align="start" sideOffset={6} className="z-10">
          <Popover.Popup className="max-h-[var(--available-height)] w-[min(360px,92vw)] overflow-y-auto rounded-xl border border-hairline bg-elevated p-2 text-sm text-primary shadow-popover">
            <Popover.Title className="px-2 py-1.5 text-xs font-medium text-secondary">{t("teamCurrent")}</Popover.Title>
            {status === "error" ? <Button variant="outline" onClick={retry}>{t("teamRetry")}</Button>
              : status === "loading" ? <output className="block p-3 text-secondary">{t("teamLoading")}</output> : <>
                {!crews.length && <p className="px-2 py-3 text-secondary">{t("teamEmpty")}</p>}
                {(crews.length > 0 || missing) && <section className="border-b border-hairline pb-1">
                  {missing && <p className="px-2 py-1 text-secondary">{t("teamMissing")}</p>}
                  <Button variant="ghost" className="w-full justify-start aria-pressed:bg-active" aria-pressed={current === null} onClick={() => choose(null)}>
                    {t("teamNone")}{current === null && <Check className="ml-auto size-4"/>}
                  </Button>
                  {crews.map(item => <Button key={item.id} variant="ghost" aria-pressed={current === item.id}
                    className="h-auto w-full justify-start gap-2 py-2 text-left aria-pressed:bg-active"
                    disabled={!!item.invalidPresetIds?.length} onClick={() => choose(item.id)}>
                    <span className="grid min-w-0 flex-1 gap-1 whitespace-normal break-words">
                      <span>{item.name}</span>
                      <span className="text-xs font-normal text-secondary">
                        {groups.get(item.id)?.map(id => names.get(id) ?? t("teamMissingRole")).join(" · ")
                          ?? t(members.isError || members.data ? "teamMembersError" : "teamLoading")}
                      </span>
                    </span>
                    <span className="text-xs font-normal text-secondary">{t("teamSize", { total: item.presetCount })}</span>
                    {current === item.id && <Check className="size-4"/>}
                  </Button>)}
                </section>}
                <div className="grid gap-1 py-1">
                  <Button size="sm" variant="ghost" className="justify-start" onClick={() => manage("crew-editor")}><Plus className="size-4"/>{t("teamNew")}</Button>
                  <Button size="sm" variant="ghost" className="justify-start" onClick={() => manage("list")}><Settings2 className="size-4"/>{t("teamManage")}</Button>
                </div>
                {(crews.length > 0 || defaults !== null) && <div className="flex items-center justify-between border-t border-hairline pt-1">
                  {current !== defaults && (!defaults || crews.some(item => item.id === defaults && !item.invalidPresetIds?.length))
                    ? <Button variant="ghost" size="sm" onClick={() => choose(defaults)}><RotateCcw className="size-3"/>{t("teamRestore")}</Button>
                    : <span className="px-2 text-xs text-secondary">{t("teamHint")}</span>}
                  <Button variant="ghost" size="sm" onClick={() => { setOpen(false); onSettings(); }}>{t("teamSettings")}</Button>
                </div>}
              </>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function TeamDefaultRow({ project, global, value, update, crews }: {
  project: boolean;
  global: string | null;
  value: string | null | undefined;
  update: (value: string | null | undefined) => void;
  crews: readonly CrewSummary[];
}) {
  const { t } = useTranslation("workbench");
  const available = crews.filter(item => project || !item.projectId);
  const inherited = global ? available.find(item => item.id === global && !item.projectId && !item.invalidPresetIds?.length)?.name ?? t("teamMissing") : t("teamOff");
  const missing = value && !available.some(item => item.id === value);
  return <div className="grid items-center gap-2 py-3 sm:grid-cols-2">
    <div className="grid gap-1">
      <span>{t("teamDefault")}</span>
      <span className="text-xs text-secondary">{t("teamHint")}</span>
    </div>
    <div className="flex min-w-0 items-center gap-1">
      {project && value !== undefined && <Button size="sm" variant="ghost" aria-label={t("teamReset")} onClick={() => update(undefined)}><RotateCcw className="size-4"/></Button>}
      <Select aria-label={t("teamDefault")} className="h-9 flex-1 text-sm"
        value={value === undefined ? "inherit" : value === null ? "none" : "id:" + value}
        onValueChange={next => update(next === "inherit" ? undefined : next === "none" ? null : next.slice(3))}
        options={[
          ...(project ? [{ value: "inherit", label: t("teamInherit", { name: inherited }) }] : []),
          { value: "none", label: t("teamOff") },
          ...(missing ? [{ value: "id:" + value, label: t("teamMissing"), disabled: true }] : []),
          ...available.map(item => ({ value: "id:" + item.id, label: item.invalidPresetIds?.length ? item.name + " · " + t("teamMissingRole") : item.name, disabled: !!item.invalidPresetIds?.length,
            description: item.invalidPresetIds?.length ? t("teamMissingRole") : t("teamSize", { total: item.presetCount }) })),
        ]}/>
    </div>
  </div>;
}
