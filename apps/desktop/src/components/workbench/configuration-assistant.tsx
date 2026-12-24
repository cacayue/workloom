import type { PresetSkillRef } from "@workloom/contracts";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComposerExecutionMenuSections } from "@/features/thread/composer-execution-menu";
import type { ComposerCrewMentionCandidate, ComposerPresetMentionCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";

type Fields = { name: string; description: string; prompt?: string; skills?: readonly PresetSkillRef[]; selectedIds?: readonly string[] };
type Patch = Partial<Fields>;
export type AssistantRenderer = (editor: ReactNode, draft: Fields, write: (patch: Patch) => void) => ReactNode;
type Reply = { patch?: Patch; note?: string; choices?: string[] };
type Turn = { request: string; answer: string };
const labels = { name: "名称", description: "职责", prompt: "提示词", skills: "技能", selectedIds: "成员" };

function reconcile(current: Fields, expected: Fields, proposed: Patch) {
  const patch: Patch = {};
  const changed: string[] = [];
  const kept: string[] = [];
  for (const key of Object.keys(labels) as (keyof Fields)[]) {
    if (proposed[key] === undefined || current[key] === undefined) continue;
    if (JSON.stringify(current[key]) !== JSON.stringify(expected[key])) kept.push(labels[key]);
    else if (JSON.stringify(current[key]) !== JSON.stringify(proposed[key])) {
      Object.assign(patch, { [key]: proposed[key] });
      changed.push(labels[key]);
    }
  }
  return { patch, changed, kept };
}

export function ConfigurationAssistant({ children, title, initial, expanded, draft, write, ask, presets, crews, skills, exit, history, record }: {
  children: ReactNode; title: string; initial: string; expanded: boolean; draft: Fields;
  write: (patch: Patch) => void; ask: (message: string, snapshot: Fields, signal: AbortSignal) => Promise<Reply>;
  presets: ComposerPresetMentionCandidate[]; crews: ComposerCrewMentionCandidate[]; skills: readonly ComposerSkillCandidate[];
  exit: () => void; history: Turn[]; record: (turn: Turn) => void;
}) {
  const [open, show] = useState(expanded);
  const [input, edit] = useState(initial);
  const [pending, wait] = useState("");
  const [failure, fail] = useState("");
  const [choices, choose] = useState<string[]>([]);
  const [undo, remember] = useState<{ before: Patch; after: Fields }>();
  const [menu, toggle] = useState(false);
  const [index, select] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const latest = useRef(draft);
  useLayoutEffect(() => { latest.current = draft; });
  useLayoutEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [history, open, pending, failure]);
  function close() {
    toggle(false);
    show(false);
    button.current?.focus();
  }
  async function send(message: string) {
    if (!message.trim() || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(message);
    edit("");
    toggle(false);
    fail("");
    choose([]);
    try {
      const result = await ask(message, draft, controller.signal);
      if (controller.signal.aborted) return;
      const { patch, changed, kept } = reconcile(latest.current, draft, result.patch ?? {});
      if (changed.length) {
        const before = Object.fromEntries(Object.keys(patch).map(key => [key, draft[key as keyof Fields]]));
        remember({ before, after: { ...draft, ...patch } });
        write(patch);
      } else remember(undefined);
      choose(result.choices ?? []);
      const answer = [changed.length && "已填写" + changed.join("、") + "。", kept.length && "保留手改的" + kept.join("、") + "。", result.note].filter(Boolean).join("");
      record({ request: message, answer: answer || "草稿已符合要求。" });
    } catch (error) {
      if (!controller.signal.aborted) {
        fail(error instanceof Error ? error.message : "请求失败");
        edit(message);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        wait("");
      }
    }
  }
  function insert(item: { name: string }) {
    edit(input.replace(/@[^\s@]*$/, "") + (skills.some(skill => skill === item) ? "$" : "@") + item.name + " ");
    toggle(false);
    box.current?.focus();
  }
  const query = input.match(/@([^\s@]*)$/)?.[1] ?? "";
  const match = (item: { name: string }) => item.name.includes(query);
  const roles = presets.filter(match);
  const teams = crews.filter(match);
  const tools = skills.filter(match);
  const options = [...roles, ...teams, ...tools];
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (menu) { toggle(false); box.current?.focus(); }
      else if (open) close();
      else exit();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [menu, open, exit]);
  return <main className="grid h-dvh place-items-center bg-subtle p-2 text-sm text-primary">
    <section className="flex h-full max-h-[760px] w-full min-w-0 max-w-[1100px] flex-col overflow-hidden rounded-xl border border-hairline bg-surface">
      <header className="flex items-center justify-between border-b border-hairline px-5 py-3">
        <h1 className="font-semibold">{title}</h1>
        <Button ref={button} size="sm" variant="outline" aria-expanded={open} onClick={() => open ? close() : show(true)}>
          <Sparkles className="size-4" />{open ? <><span className="hidden md:inline">收起助手</span><span className="md:hidden">返回表单</span></> : "配置助手"}
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className={open ? "hidden min-w-0 flex-1 flex-col md:flex" : "flex min-w-0 flex-1 flex-col"}>{children}</div>
        {open && <aside aria-label="配置助手" className="flex min-h-0 w-full flex-col border-hairline md:w-2/5 md:border-l">
          <div ref={log} className="flex-1 space-y-4 overflow-y-auto p-5 leading-relaxed wrap-anywhere" aria-live="polite">
            <h2 className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-accent" />配置助手</h2>
            {!history.length && !pending && <p className="text-secondary">描述要完成的工作，或引用现有配置。修改会直接填入草稿，保存后生效。</p>}
            {history.map((turn, i) => <div key={i} className="space-y-3">
              {turn.request && <p className="ml-6 rounded-xl bg-subtle px-4 py-3">{turn.request}</p>}
              <p>{turn.answer}</p>
            </div>)}
            {pending ? <><p>{pending}</p><Button size="sm" variant="outline" onClick={() => {
              active.current?.abort();
              active.current = null;
              edit(pending);
              wait("");
            }}>停止生成</Button></> : <>
              {failure && <p role="alert">{failure}，草稿已保留。</p>}
              {choices.map(choice => <Button key={choice} size="sm" variant="outline" onClick={() => void send(choice)}>{choice}</Button>)}
              {undo && <Button size="sm" variant="outline" onClick={() => {
                const { patch, changed, kept } = reconcile(draft, undo.after, undo.before);
                write(patch);
                remember(undefined);
                record({ request: "", answer: (changed.length ? "已撤销" + changed.join("、") + "。" : "") + (kept.length ? "保留手改的" + kept.join("、") + "。" : "") });
              }}>撤销本轮</Button>}
            </>}
          </div>
          <form className="relative m-4 rounded-xl border border-hairline p-3 focus-within:ring-1 focus-within:ring-accent" onSubmit={event => { event.preventDefault(); void send(input); }}>
            {menu && <div className="absolute inset-x-0 bottom-full mb-2 max-h-[40dvh] overflow-auto rounded-lg border border-hairline bg-surface p-2">
              <ComposerExecutionMenuSections presetMentions={roles} crewMentions={teams} memberMentions={[]} activeIndex={index} onHoverIndex={select} onSelectPreset={insert} onSelectCrew={insert}/>
              {tools.map((tool, i) => <Button key={tool.name} type="button" size="sm" variant={i + roles.length + teams.length === index ? "outline" : "ghost"} onClick={() => insert(tool)}>${tool.name}</Button>)}
              {!options.length && <p>没有匹配的引用</p>}
            </div>}
            <textarea ref={box} aria-label="配置需求" readOnly={!!pending} className="w-full resize-none bg-transparent outline-none" placeholder="描述需求，或输入 @ 引用" value={input} onChange={event => {
              edit(event.target.value);
              select(0);
              toggle(/@[^\s@]*$/.test(event.target.value));
            }} onKeyDown={event => {
              if (event.nativeEvent.isComposing || !menu || !options.length) return;
              if (event.key === "Enter") insert(options[index]!);
              else if (event.key === "ArrowDown" || event.key === "ArrowUp") select((index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
              else return;
              event.preventDefault();
            }}/>
            <div className="flex justify-between">
              <Button disabled={!!pending} type="button" size="sm" variant="ghost" onClick={() => { toggle(!menu); select(0); box.current?.focus(); }}>@ 引用</Button>
              <Button type="submit" variant="primary" size={failure ? "sm" : "iconSm"} aria-label={failure ? "重试" : "发送需求"} disabled={!!pending || !input.trim()}>{failure ? "重试" : <ArrowUp className="size-4"/>}</Button>
            </div>
          </form>
        </aside>}
      </div>
    </section>
  </main>;
}
