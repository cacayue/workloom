import { TeamPicker, TeamDefaultRow } from "./team-picker";
import { Folder, Plus, Settings2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { ExecutionTeamDialog, type ExecutionTeamDialogProps } from "./execution-team-dialog";
import type { CrewMixSelection } from "@/features/thread/draft-store";

type Catalog = Omit<ExecutionTeamDialogProps, "open" | "onOpenChange" | "crewMix" | "onCrewMixChange" | "onApplyToMessage">;
const models = ["GPT-6.3-Astra · 低", "GPT-5.4 · 高", "Claude Sonnet 4.5"];
const baseModel = "GPT-6.3-Astra · 低";
export function RoleDefaults({
  catalog, view = "composer", state = "ready",
}: {
  catalog: Catalog;
  view?: "composer" | "picker" | "settings" | "global";
  state?: "ready" | "empty" | "selected" | "failed" | "loading" | "long";
}) {
  const [panel, setPanel] = useState<"list" | "crew-editor" | null>(null);
  const [mix, setMix] = useState<CrewMixSelection>({ baseCrewId: null, selectedPresetIds: [] });
  const [status, setStatus] = useState(state);
  const [settings, setSettings] = useState(view === "settings" || view === "global");
  const [project, setProject] = useState(view !== "global");
  const [global, setGlobal] = useState<string | null>(null);
  const [local, setLocal] = useState<string | null | undefined>(state === "selected" ? catalog.crews[0]!.id : undefined);
  const saved = project ? local : global;
  const defaults = local === undefined ? global : local;
  const [current, setCurrent] = useState(state === "long" ? catalog.crews[0]!.id : defaults);
  const [model, setModel] = useState("");
  const [draft, setDraft] = useState("");
  const [previous, setPrevious] = useState<{ current: string | null; model: string; draft: string }>();
  const update = (value: string | null | undefined) => project ? setLocal(value) : setGlobal(value ?? null);
  return <main className="grid min-h-dvh items-end justify-items-center bg-canvas px-3 pb-[10dvh] text-sm text-primary">
    <section className="w-full min-w-0 max-w-[760px]">
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-lg font-semibold">MyAgent</h1>
        {previous && <Button size="sm" variant="ghost" onClick={() => {
          setCurrent(previous.current); setDraft(previous.draft); setModel(previous.model); setPrevious(undefined);
        }}>返回上一稿</Button>}
        <Button size="sm" variant="ghost" onClick={() => {
          setPrevious({ current, model, draft }); setCurrent(defaults); setDraft(""); setModel("");
        }}><Plus className="size-4"/>新建对话</Button>
        <Button size="sm" variant="ghost" aria-label="工作区设置" onClick={() => setSettings(true)}><Settings2 className="size-4"/></Button>
      </header>
      <div className="rounded-2xl border border-hairline bg-surface p-2 focus-within:border-strong">
        <textarea className="min-h-20 w-full resize-none bg-transparent px-2 py-2 text-sm" aria-label="对话草稿" placeholder="输入任务，或用 @ 调用角色" value={draft} onChange={e => setDraft(e.target.value)}/>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <TeamPicker crews={catalog.crews} teams={Object.values(catalog.crewDetails)} presets={catalog.presetSummaries} projectId="orders"
            initialOpen={view === "picker"} current={current} defaults={defaults} onChoose={setCurrent}
            onManage={setPanel} onSettings={() => setSettings(true)}
            status={status === "failed" ? "error" : status === "loading" ? "loading" : "ready"}
            retry={() => setStatus("ready")}/>
          <Select aria-label="本次模型" className="ml-auto w-auto border-transparent bg-transparent" value={model || baseModel} onValueChange={setModel} options={models.map(value => ({ value, label: value }))}/>
        </div>
      </div>
      <div className="flex items-center gap-2 px-2 py-2 text-xs text-secondary"><Folder className="size-4"/>MyAgent · 首发隔离</div>
    </section>
    <Dialog title="工作区" size="lg" open={settings} onOpenChange={setSettings}>
      <div className="flex gap-4 border-b border-hairline">
        {["全局默认", "项目设置"].map((text, i) => <Button key={text} variant="ghost" aria-pressed={project === Boolean(i)}
          className="rounded-none px-0 aria-pressed:border-b-2 aria-pressed:border-primary aria-pressed:font-semibold"
          onClick={() => setProject(Boolean(i))}>{text}</Button>)}
      </div>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">对话默认值</h2>
        <span className="text-xs text-secondary">{project ? "MyAgent" : "所有项目"}</span>
      </div>
      <div className="divide-y divide-hairline">
        <div className="flex flex-wrap justify-between gap-2 py-3"><span>模型与推理强度</span><span className="text-secondary">{baseModel}</span></div>
        <TeamDefaultRow project={project} global={global} value={saved} crews={catalog.crews} update={update}/>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
        <p className="text-xs text-secondary">仅影响新对话，当前草稿保持不变。</p>
        <Button size="sm" onClick={() => setSettings(false)}>完成</Button>
      </footer>
    </Dialog>
    {panel && <ExecutionTeamDialog {...catalog} open initialTab="crew" initialSubview={panel}
      onOpenChange={next => { if (!next) setPanel(null); }}
      initialTeam={current ? catalog.crewDetails[current] : undefined}
      crewMix={mix} onCrewMixChange={setMix}
      onApplyToMessage={payload => {
        const names = payload.kind === "crew" ? [payload.crew.name] : payload.presets.map(item => item.name);
        setDraft(text => [text, ...names.map(name => "@" + name)].filter(Boolean).join(" "));
        setPanel(null);
      }}/>}
  </main>;
}
