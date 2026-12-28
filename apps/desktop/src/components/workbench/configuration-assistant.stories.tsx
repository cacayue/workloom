import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SourceText } from "./message-lookup";
import { sourceRound } from "./message-lookup-fixtures";
import { useLayoutEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { TooltipProvider } from "@/components/ui/tooltip";
import { type AssistantRenderer, ConfigurationAssistant, useAssistantDraft } from "./configuration-assistant";
import { PresetEditorView } from "./execution-preset-editor";
import { CrewEditorView, type CrewEditorDraftSnapshot } from "./crew-editor-view";
import { INITIAL_CREWS, INITIAL_PRESETS, STORY_PROVIDERS, STORY_PROJECTS, STORY_SKILLS, STORY_FILES, validateCatalogSnapshot, validateSaveCrew, validateSavePreset } from "./execution-presets-fixtures";

function DraftObserver({ fields, selection, report }: {
  fields: Parameters<AssistantRenderer>[1];
  selection: Parameters<AssistantRenderer>[3];
  report: (name: string, changed: boolean) => void;
}) {
  const model = JSON.stringify(selection);
  const [initial] = useState(model);
  useLayoutEffect(() => {
    report(fields.name, Boolean(fields.name || fields.description || fields.prompt ||
      fields.skills?.length || fields.selectedIds?.length || model !== initial));
  }, [report, fields, model, initial]);
  return null;
}

type History = { request: string; answer: string }[];
function Review({ crew = false, failure = false, empty = false, copy = false, clarify = false, libraryEmpty = false, protect = false, uncertain = false, consult = false }) {
  const [reading, read] = useState(false);
  const returnTo = useRef<HTMLButtonElement>(null);
  const [confirm, askDiscard] = useState("");
  const [unknown, markUnknown] = useState<typeof INITIAL_PRESETS[number]>();
  const [checked, showCatalog] = useState(false);
  const resume = useRef<HTMLButtonElement>(null);
  const childDraft = useAssistantDraft();
  const current = useRef({ name: "", changed: false });
  const [history, record] = useState<History>([]);
  const [child, reply] = useState<History>([]);
  const failed = useRef(false);
  const [nested, nest] = useState(false);
  const [done, finish] = useState("");
  const [draft, restore] = useState<CrewEditorDraftSnapshot>();
  const [presets, update] = useState(libraryEmpty ? [] : INITIAL_PRESETS.filter((_, i) => [0, 1, 2, 5].includes(i)));
  const base = INITIAL_PRESETS[0]!;
  const team = crew && !nested;
  const parent = useAssistantDraft(protect ? "" : "组建验收小组，覆盖架构、界面和问题复现。");
  const [missingRole, suggest] = useState("");
  const create = nested || empty || copy || clarify;
  const crews = libraryEmpty ? [] : INITIAL_CREWS.slice(0, 1);
  const catalog = validateCatalogSnapshot(presets, crews, STORY_PROVIDERS);
  function back() {
    if (nested) { childDraft.reset(); markUnknown(undefined); showCatalog(false); nest(false); reply([]); }
    else finish("已关闭");
  }
  function leave() {
    if (!protect) return back();
    if (confirm) return askDiscard("");
    const session = team ? parent : childDraft;
    if (current.current.changed || session.input || (nested ? child : history).length || unknown) {
      askDiscard(current.current.name.trim() || (team ? "新建 Crew" : "新建预设"));
    }
    else back();
  }
  const renderAssistant: AssistantRenderer = (editor, fields, write, selection) => <>
    {protect && <DraftObserver key={team ? "crew" : "preset"} report={(name, changed) => { current.current = { name, changed }; }} fields={fields} selection={selection} />}
    <ConfigurationAssistant suspended={reading}
    title={team ? "新建 Crew" : copy ? "复制预设" : create ? "新建预设" : "编辑预设"}
    expanded={team || create || failure} draft={fields} write={write} exit={leave}
    history={nested ? child : history} record={turn => (nested ? reply : record)(prev => [...prev, turn])}
    session={team ? parent : protect ? childDraft : undefined}
    initial={empty ? "" : clarify ? "帮我处理缺陷。" : nested ? missingRole : "让 @架构审校 的结论更容易复核。"}
    presets={presets.map(p => ({ kind: "preset", id: p.id, name: p.name, description: p.description, status: "ready" }))}
    crews={crews.map(c => ({ kind: "crew", ...c, presetCount: c.presetIds.length, status: "ready" }))}
    skills={STORY_SKILLS}
    ask={async (message, snapshot, signal) => {
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, 1500);
        signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      signal.throwIfAborted();
      if (failure && !failed.current) { failed.current = true; throw new Error("离线示例请求超时"); }
      if (clarify && message === "帮我处理缺陷。") return { note: "复现后还需要提出修复方案吗？", choices: ["仅复现", "同时给出方案"] };
      if (team) {
        suggest("创建问题复现预设。");
        const ids = presets.filter(p => ["架构审校", "界面核验"].includes(p.name)).map(p => p.id);
        return { patch: { name: "交付验收组", description: "核对架构契约和界面体验", selectedIds: [...new Set([...(snapshot.selectedIds ?? []), ...ids])] },
          note: (ids.length ? "架构审校核对契约，界面核验检查体验。" : "") + "可在成员下方新建复现预设。单独保存后，取消 Crew 仍会保留该预设。" };
      }
      const skill = STORY_SKILLS.find(item => message.includes("$" + item.name));
      if (skill && snapshot.skills && !snapshot.skills.some(item => item.name === skill.name)) {
        const { name, scope, path } = skill;
        return { patch: { skills: [...snapshot.skills, { name, scope, ...(path ? { path } : {}) }] } };
      }
      if (create && !copy) return { patch: { name: "问题复现", description: "复现缺陷并记录证据", prompt: "记录环境、操作步骤、预期与实际结果。" + (message === "同时给出方案" ? "给出修复建议。" : "") } };
      return { patch: { prompt: "先列出契约差异，再给出复现步骤、影响范围和证据。不要改动代码。" } };
    }}>
      {consult && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-5 py-2">
        <span className="text-xs text-secondary">{nested ? "小组和新成员均未保存" : "小组未保存"}</span>
        <Button ref={returnTo} size="sm" variant="outline" onClick={() => read(true)}>查看原对话</Button>
      </div>}
      {nested && protect && <p className="px-5 pt-3 text-xs text-secondary">即使不保存小组，单独保存的预设也会保留。</p>}
      {editor}
    </ConfigurationAssistant>
    {consult && <Dialog size="md" open={reading} onOpenChange={read}
      title="原对话" description="只读查看，编辑中的内容仍留在本窗口。" closeLabel={nested ? "返回编辑成员" : "返回编辑小组"}
      finalFocus={() => returnTo.current}>
      <SourceText source={sourceRound(STORY_PROJECTS[0]!.name)} term="" />
    </Dialog>}
  </>;
  if (done) return <p className="p-6">{done}</p>;
  return <TooltipProvider>
      {team ? <CrewEditorView renderAssistant={renderAssistant} mode="create" projects={STORY_PROJECTS} activeProjectId="orders" presets={catalog.presetSummaries}
        initialPresetIds={[]} restoredDraft={draft}
        onCreatePresetForMissing={snapshot => { restore(snapshot); nest(true); }}
        onSaveCrew={async body => validateSaveCrew(body)} onSaved={saved => finish(saved.name)} onCancel={leave} /> :
        <PresetEditorView renderAssistant={renderAssistant} presets={presets} presetSummaries={catalog.presetSummaries} providers={STORY_PROVIDERS} projects={STORY_PROJECTS}
          activeProjectId="orders" availableSkills={STORY_SKILLS} availableFiles={STORY_FILES} initialCreate={create} initialDuplicateFromId={copy ? base.id : undefined} initialPresetId={nested ? undefined : base.id}
          onBack={leave} onDeletePreset={() => finish("已移除示例")} onSavePreset={async body => {
            const saved = validateSavePreset(body, presets);
            if (!uncertain) return saved;
            markUnknown(saved);
            throw new Error("未收到保存结果。请先到预设列表核对，不要重复创建。");
          }} unconfirmedSave={unknown && <div className="space-y-2 rounded-md border border-hairline p-3 text-xs">
            <p role="alert">未收到保存结果。请核对预设列表，不要重复创建。</p>
            <Button size="sm" variant="outline" onClick={() => showCatalog(true)}>只读核对预设列表</Button>
            {checked && <div aria-live="polite" className="space-y-2">
              <p>列表中有同名预设，但缺少本次创建的编号，仍无法确认是否保存成功。</p>
              {[...presets, unknown].filter(item => item.name === unknown.name && item.projectId === unknown.projectId)
                .map(item => <p key={item.id} className="break-words">{item.name} · {item.description} · {item.projectId ? STORY_PROJECTS.find(project => project.id === item.projectId)?.name : "全局"}</p>)}
            </div>}
          </div>}
          onSaved={saved => {
            if (!nested) return finish(saved.name);
            suggest("");
            update([...presets, saved]);
            if (draft) restore({ ...draft, selectedIds: [...new Set([...draft.selectedIds, saved.id])] });
            back();
          }} />}
      {confirm && <Dialog open onOpenChange={open => { if (!open) askDiscard(""); }} initialFocus={resume}
        title={`放弃对「${confirm}」的修改？`}
        description={unknown ? "保存结果仍未确认。放弃本地草稿不会撤销可能已完成的保存。" : nested ? "只放弃当前预设，小组草稿会保留。" : team ? "已单独保存的预设会保留。" : "未保存的内容和助手对话会丢失。"}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="danger" onKeyDown={event => { if (event.repeat) event.preventDefault(); }}
            onClick={() => { askDiscard(""); back(); }}>放弃修改</Button>
          <Button variant="ink" ref={resume} onClick={() => askDiscard("")}>继续编辑</Button>
        </div>
      </Dialog>}
  </TooltipProvider>;
}

export default { title: "Design-Only/ConfigurationAssistant", component: Review, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Review>;
type Story = StoryObj<typeof Review>;
export const Preset: Story = {};
export const Crew: Story = { args: { crew: true } };
export const Retry: Story = { args: { failure: true } };
export const Empty: Story = { args: { empty: true } };
export const Copy: Story = { args: { copy: true } };
export const Clarify: Story = { args: { clarify: true } };
export const GuardPreset: Story = { args: { protect: true, empty: true } };
export const ConsultCrew: Story = { args: { protect: true, crew: true, consult: true } };
export const GuardCrew: Story = { args: { protect: true, crew: true } };
export const UnknownSave: Story = { args: { protect: true, empty: true, uncertain: true } };
export const EmptyCrew: Story = { args: { crew: true, libraryEmpty: true } };
