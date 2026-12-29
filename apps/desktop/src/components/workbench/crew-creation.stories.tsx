import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowLeft, Plus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { CrewMemberRow } from "./crew-member-row";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { INITIAL_PRESETS, STORY_PROVIDERS, validateCatalogSnapshot } from "./execution-presets-fixtures";

const roles = [
  ["Workloom 业务与架构专家", "梳理业务需求，评估设计方案，规划后续里程碑。", "基于 Workloom 项目文档和现有架构，输出可实施、可独立验收的开发设计与计划。"],
  ["Workloom 全栈开发专家", "开发前端与 Host 后端，联调接口，修复缺陷。", "负责代码重构与测试验证，遵循项目现行开发规范和架构边界。"],
  ["Workloom 首席 UI/UX 设计专家", "设计产品交互、视觉界面与设计系统。", "以国际设计大奖水准和人机交互最佳实践为目标，提供可落地、可体验、可验证的设计方案。"],
];
const catalog = validateCatalogSnapshot(roles.map(([name, description, prompt], i) => ({
  ...INITIAL_PRESETS[0]!, id: "crew-role-" + i, name, description, prompt,
})), [], STORY_PROVIDERS);

function Creation({ state = "ready" }: { state?: "ready" | "empty" | "error" | "loading" | "long" }) {
  const [status, setStatus] = useState(state);
  const [members, setMembers] = useState(state === "empty" ? [] : catalog.presetSummaries);
  const [name, setName] = useState("Workloom 研发组");
  const [scope, setScope] = useState("project");
  const [selected, setSelected] = useState<string[]>([]);
  const [panel, setPanel] = useState("");
  const [draft, setDraft] = useState("");
  const [preset, setPreset] = useState("");
  const reason = !name.trim() ? "请填写名称" : !selected.length ? "至少选择 1 位成员才能创建" : "";
  return <div className="grid h-dvh place-items-center bg-canvas p-2 text-sm text-primary sm:p-6">
    <div className="flex h-full max-h-[720px] w-full max-w-[1060px] overflow-hidden rounded-xl border border-hairline bg-surface">
      <main className={`${panel ? "hidden lg:flex" : "flex"} min-w-0 flex-1 flex-col`}>
        <header className="flex items-center gap-2 border-b border-hairline px-4 py-3">
          <Button variant="ghost" size="sm" aria-label="返回" onClick={() => setPanel("退出创建")}><ArrowLeft className="size-4"/></Button>
          <h1 className="flex-1 font-semibold">新建 Crew</h1>
          <Button variant="ghost" size="sm" onClick={() => setPanel("原对话")}>查看原对话</Button>
          <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setPanel("配置助手")}><Sparkles className="size-4"/>助手</Button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="名称" value={name} onValueChange={setName}/>
            <div className="grid gap-1.5 text-xs font-medium text-secondary">可见范围
              <Select aria-label="可见范围" value={scope} onValueChange={setScope} options={[{value:"project",label:"仅当前项目（MyAgent）"},{value:"global",label:"所有项目"}]}/>
            </div>
          </div>
          <label className="grid gap-1.5 text-xs font-medium text-secondary">用途描述
            <textarea rows={2} className="field-sizing-content min-h-16 resize-y rounded-md border border-hairline bg-canvas px-2.5 py-2 text-sm text-primary" defaultValue="完成 Workloom 的设计、UI、研发和测试。"/>
          </label>
          <section aria-label="成员">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">成员</h2>
              <span aria-live="polite" className="flex-1 text-xs text-secondary">已选 {selected.length} / {members.length}</span>
              <Button size="sm" variant="ghost" onClick={() => setPanel("新建执行预设")}><Plus className="size-4"/>新建执行预设</Button>
            </div>
            {status === "error" ? <Button variant="outline" onClick={() => setStatus("ready")}>成员加载失败，重试</Button> :
            status === "loading" ? "正在加载成员…" : !members.length ? "还没有成员，请先新建执行预设。" :
            members.map((member,i) => {
              const checked = selected.includes(member.id);
              const title = status === "long" ? member.name.repeat(4) : member.name;
              return <CrewMemberRow key={member.id} name={title} disabled={false} checked={checked}
                description={[member.description, roles[i]?.[2]].join("")}
                onChange={() => setSelected(checked ? selected.filter(id => id !== member.id) : [...selected, member.id])} />;
            })}
          </section>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline px-5 py-3">
          <output className="mr-auto text-xs text-secondary">{reason || "创建后不会自动执行任务。"}</output>
          <Button variant="ghost" onClick={() => setPanel("退出创建")}>取消</Button>
          <Button variant="ink" disabled={!!reason} onClick={() => setPanel("创建预览")}>创建 Crew</Button>
        </footer>
      </main>
      <aside className={`${panel ? "flex" : "hidden lg:flex"} w-full flex-col gap-4 overflow-auto border-l border-hairline bg-canvas p-5 lg:w-[350px]`}>
        <div className="flex items-center gap-2 font-medium"><Sparkles className="size-4"/>{panel || "配置助手"}
          {panel && <Button variant="ghost" size="sm" className="ml-auto" aria-label="返回表单" onClick={() => setPanel("")}><X className="size-4"/></Button>}
        </div>
        {panel === "新建执行预设" ? <>
          <FormField label="预设名称" value={preset} onValueChange={setPreset}/>
          <p>预设单独保存。取消创建 Crew 后，预设仍会保留。</p>
          <Button variant="ink" disabled={!preset.trim()} onClick={() => {
            const id = "new-" + members.length;
            const added = validateCatalogSnapshot([{...INITIAL_PRESETS[0]!,id,name:preset.trim(),description:"自定义执行预设"}],[],STORY_PROVIDERS);
            setMembers([...members,...added.presetSummaries]);
            setSelected([...selected,id]);
            setStatus("ready");
            setPreset("");
            setPanel("");
          }}>添加到预览</Button>
        </> : panel === "创建预览" ? <p className="break-words">{name} · {selected.length} 位成员。仅预览，未写入项目。</p> :
        panel === "退出创建" ? <><p>退出会放弃当前 Crew 草稿。</p><Button variant="outline" onClick={() => setPanel("")}>继续编辑</Button><Button variant="danger" onClick={() => location.reload()}>放弃草稿并重置预览</Button></> :
        panel === "原对话" ? <p>示例对话：组建一支负责 Workloom 设计、研发与测试的小组。</p> :
        <><p className="leading-6 text-secondary">描述团队的目标和分工，或引用已有成员。</p>
          <textarea aria-label="配置助手草稿" className="mt-auto min-h-28 resize-none rounded-xl border border-hairline bg-surface p-3" placeholder="描述你的需求…" value={draft} onChange={e => setDraft(e.target.value)}/>
          <small className="text-secondary">Story 仅预览草稿，不发送消息。</small></>}
      </aside>
    </div>
  </div>;
}

export default { title: "Workbench/CrewCreation", component: Creation, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Creation>;
type Story = StoryObj<typeof Creation>;
export const Create: Story = {};
