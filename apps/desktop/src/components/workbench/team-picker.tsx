import { MaterialPortal, WorkspaceMaterial } from "@/components/ui/material-portal";
import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import type { AgentPresetSummary, Crew, CrewSummary } from "@workloom/contracts";
import { Check, ChevronDown, Plus, RotateCcw, Settings2, UserRound, Users } from "lucide-react";
import { useContext, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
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
  // A sideways tooltip can flip vertically. Keep it outside the entire list.
  const workspace = useContext(WorkspaceMaterial);
  const menu = useRef<HTMLDivElement>(null);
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
        render={<Button size="sm" variant="ghost" className={`h-8 min-w-0 max-w-[min(220px,55vw)] rounded-full px-2.5 ${current && !missing ? "bg-signal-soft text-primary" : "data-popup-open:bg-active"}`}/>}>
        <Users className="size-4"/><span className="truncate">{label}</span><ChevronDown className={open ? "size-3 rotate-180" : "size-3"}/>
      </Popover.Trigger>
      <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner side="top" align="start" sideOffset={6} className="z-10">
          <Popover.Popup ref={menu} className="workspace-popup max-h-[var(--available-height)] w-[min(344px,92vw)] overflow-y-auto rounded-xl border border-hairline bg-elevated p-2 text-sm text-primary shadow-popover">
            <Popover.Title className="px-2.5 py-1 text-xs font-semibold text-primary">{t("teamCurrent")}</Popover.Title>
            {status === "error" ? <Button variant="outline" onClick={retry}>{t("teamRetry")}</Button>
              : status === "loading" ? <output className="block p-3 text-secondary">{t("teamLoading")}</output> : <>
                {!crews.length && <p className="px-2 py-3 text-secondary">{t("teamEmpty")}</p>}
                {(crews.length > 0 || missing) && <section className="workspace-team-options grid gap-0.5 border-b border-hairline pb-1">
                  {missing && <p className="px-2 py-1 text-secondary">{t("teamMissing")}</p>}
                  <Button variant="ghost" className="h-8 w-full justify-start gap-2.5 rounded-lg px-2.5 text-sm text-primary aria-pressed:bg-signal-soft" aria-pressed={current === null} onClick={() => choose(null)}>
                    <UserRound className="size-4 text-secondary"/>{t("teamNone")}{current === null && <Check className="ml-auto size-4"/>}
                  </Button>
                  {crews.map(item => (
                    <TeamOption key={item.id} item={item} anchor={workspace ? menu : undefined} selected={current === item.id}
                      roleIds={groups.get(item.id)} names={names}
                      membersUnavailable={members.isError || !!members.data || !!teams}
                      onChoose={() => choose(item.id)}/>
                  ))}
                </section>}
                <div className="grid py-1">
                  <Button size="sm" variant="ghost" className="h-7 justify-start gap-2.5 px-2.5 font-normal text-primary" onClick={() => manage("crew-editor")}><Plus className="size-4 text-secondary"/>{t("teamNew")}</Button>
                  <Button size="sm" variant="ghost" className="h-7 justify-start gap-2.5 px-2.5 font-normal text-primary" onClick={() => manage("list")}><Settings2 className="size-4 text-secondary"/>{t("teamManage")}</Button>
                </div>
                {(crews.length > 0 || defaults !== null) && <div className="flex items-center justify-between gap-1 border-t border-hairline pt-1">
                  {current !== defaults && (!defaults || crews.some(item => item.id === defaults && !item.invalidPresetIds?.length))
                    ? <Button variant="ghost" size="sm" className="h-7 px-2.5 font-normal" onClick={() => choose(defaults)}><RotateCcw className="size-3.5"/>{t("teamRestore")}</Button>
                    : <span className="px-2 text-xs text-secondary">{t("teamHint")}</span>}
                  <Button variant="ghost" size="sm" className="h-7 px-2.5 font-normal" onClick={() => { setOpen(false); onSettings(); }}>{t("teamSettings")}</Button>
                </div>}
              </>}
          </Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>
    </Popover.Root>
  );
}

function TeamOption({ item, anchor, selected, roleIds, names, membersUnavailable, onChoose }: {
  item: CrewSummary;
  anchor: RefObject<HTMLDivElement | null> | undefined;
  selected: boolean;
  roleIds: readonly string[] | undefined;
  names: ReadonlyMap<string, string>;
  membersUnavailable: boolean;
  onChoose: () => void;
}) {
  const { t } = useTranslation("workbench");
  const invalid = !!item.invalidPresetIds?.length;
  return (
    <Tooltip disabled={invalid}
      positioning={anchor ? { anchor, collisionAvoidance: { fallbackAxisSide: "start" } } : undefined}
      content={
        <span className="grid max-w-[min(280px,80vw)] gap-1 py-1 [overflow-wrap:anywhere]">
          {roleIds?.map(id => <span key={id}>{names.get(id) ?? t("teamMissingRole")}</span>)
            ?? t(membersUnavailable ? "teamMembersError" : "teamLoading")}
        </span>
      }>
      <Button variant="ghost" aria-pressed={selected}
        className="h-auto w-full flex-col items-stretch gap-1 rounded-lg px-2.5 py-2 text-left text-primary aria-pressed:bg-signal-soft"
        disabled={invalid} onClick={onChoose}>
        <span className="flex items-center gap-2.5">
          <Users className="size-4 shrink-0 text-secondary"/>
          <span className="min-w-0 flex-1 whitespace-normal break-words text-sm">{item.name}</span>
          <span className="shrink-0 text-xs font-normal text-secondary">{t("teamSize", { total: item.presetCount })}</span>
          {selected && <Check className="size-4 shrink-0"/>}
        </span>
        {(invalid || item.description.trim()) && (
          <span className="truncate pl-6.5 text-xs font-normal text-secondary">
            {invalid ? t("teamMissingRole") : item.description}
          </span>
        )}
      </Button>
    </Tooltip>
  );
}

export function TeamDefaultRow({ groupReset, project, global, value, update, crews }: {
  groupReset?: boolean;
  project: boolean;
  global: string | null;
  value: string | null | undefined;
  update: (value: string | null | undefined) => void;
  crews: readonly CrewSummary[];
}) {
  const { t } = useTranslation("workbench");
  const available = crews.filter(item => project || !item.projectId);
  const inherited = global ? available.find(item => item.id === global && !item.invalidPresetIds?.length)?.name ?? t("teamMissing") : t("teamOff");
  const missing = value && !available.some(item => item.id === value);
  return <div className={groupReset ? "@container/team" : undefined}>
    <div className={groupReset ? "grid items-center gap-2 py-3 @[30rem]/team:grid-cols-[1fr_16rem]" : "grid items-center gap-2 py-3 sm:grid-cols-2"}>
    <div className="grid gap-1">
      <span>{t("teamDefault")}</span>
      {!groupReset && <span className="text-xs text-secondary">{t("teamHint")}</span>}
    </div>
    <div className="flex min-w-0 items-center gap-1">
      {!groupReset && project && value !== undefined && <Button size="sm" variant="ghost" aria-label={t("teamReset")} onClick={() => update(undefined)}><RotateCcw className="size-4"/></Button>}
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
    </div>
  </div>;
}
