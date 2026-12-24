import { useTranslation } from "react-i18next";
import type { ModelSelection, PresetSkillRef } from "@workloom/contracts";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComposerExecutionMenuSections } from "@/features/thread/composer-execution-menu";
import type { ComposerCrewMentionCandidate, ComposerPresetMentionCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";

type Fields = { name: string; description: string; prompt?: string; skills?: readonly PresetSkillRef[]; selectedIds?: readonly string[] };
type Reference = { kind: "preset" | "crew" | "skill"; id: string; token: string };
type Patch = Partial<Fields>;
export type AssistantRenderer = (editor: ReactNode, draft: Fields, write: (patch: Patch) => void, selection?: ModelSelection) => ReactNode;
type Reply = { removeIds?: string[] | undefined; patch?: Patch; note?: string; choices?: string[] };
export type Turn = { request: string; answer: string };


function reconcile(labels: Record<keyof Fields, string>, current: Fields, expected: Fields, proposed: Patch) {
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

export function ConfigurationAssistant({ children, embedded, title, initial, expanded, draft, write, ask, presets, crews, skills, exit, history, record }: {
  embedded?: boolean; children: ReactNode; title: string; initial: string; expanded: boolean; draft: Fields;
  write: (patch: Patch) => void; ask: (message: string, snapshot: Fields, signal: AbortSignal, references: Reference[]) => Promise<Reply>;
  presets: ComposerPresetMentionCandidate[]; crews: ComposerCrewMentionCandidate[]; skills: readonly ComposerSkillCandidate[];
  exit: () => void; history: Turn[]; record: (turn: Turn) => void;
}) {
  const { t, i18n } = useTranslation("workbench");
  const labels = { name: t("assistName"), description: t("assistDescription"), prompt: t("assistPrompt"), skills: t("assistSkills"), selectedIds: t("assistMembers") };
  function feedback(changed: string[], kept: string[], undoing = false) {
    const join = (items: string[]) => items.join(i18n.language.startsWith("zh") ? "、" : ", ");
    return (changed.length ? t(undoing ? "assistRevert" : "assistFill", { fields: join(changed) }) : "")
      + (kept.length ? t("assistPreserve", { fields: join(kept) }) : "");
  }
  const [references, selectReferences] = useState<Reference[]>([]);
  const [open, show] = useState(expanded);
  const [input, edit] = useState(initial);
  const [pending, wait] = useState("");
  const [failure, fail] = useState("");
  const [choices, choose] = useState<string[]>([]);
  const [removal, confirmRemoval] = useState<{ ids: readonly string[]; expected: readonly string[] }>();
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
    confirmRemoval(undefined);
    try {
      const result = await ask(message, draft, controller.signal, references);
      if (controller.signal.aborted) return;
      selectReferences([]);
      const { patch, changed, kept } = reconcile(labels, latest.current, draft, result.patch ?? {});
      if (changed.length) {
        const before = Object.fromEntries(Object.keys(patch).map(key => [key, draft[key as keyof Fields]]));
        remember({ before, after: { ...draft, ...patch } });
        write(patch);
      } else remember(undefined);
      if (result.removeIds?.length && draft.selectedIds && !kept.includes(labels.selectedIds)) {
        confirmRemoval({ ids: result.removeIds, expected: patch.selectedIds ?? draft.selectedIds });
      }
      choose(result.choices ?? []);
      const answer = feedback(changed, kept) + (result.note ?? "");
      record({ request: message, answer: answer || t("assistSame") });
    } catch (error) {
      if (!controller.signal.aborted) {
        fail(error instanceof Error ? error.message : t("assistFailed"));
        edit(message);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        wait("");
      }
    }
  }
  function insert(item: ComposerPresetMentionCandidate | ComposerCrewMentionCandidate | ComposerSkillCandidate) {
    const token = ("kind" in item ? "@" : "$") + item.name;
    const ref: Reference = "kind" in item ? { token, kind: item.kind, id: item.id } : { token, kind: "skill", id: item.name };
    selectReferences(prev => [...prev.filter(r => r.token !== token), ref]);
    edit(input.replace(/@[^\s@]*$/, "") + token + " ");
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
      if (embedded && (!open || (!menu && document.querySelector("[role=listbox], [role=menu]")))) return;
      event.preventDefault();
      event.stopPropagation();
      if (menu) { toggle(false); box.current?.focus(); }
      else if (open) close();
      else exit();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [menu, open, exit, embedded]);
  return <div data-configuration={embedded || undefined} className={embedded ? "flex min-h-0 flex-1 flex-col text-sm" : "grid h-dvh place-items-center bg-subtle p-2 text-sm text-primary"}>
    <section className={embedded ? "flex min-h-0 flex-1 flex-col" : "flex h-full max-h-[760px] w-full min-w-0 max-w-[1100px] flex-col overflow-hidden rounded-xl border border-hairline bg-surface"}>
      <header className="flex items-center justify-between border-b border-hairline px-5 py-3">
        {embedded ? <Button size="sm" variant="ghost" onClick={exit}>← {title}</Button> : <h1 className="font-semibold">{title}</h1>}
        <Button ref={button} size="sm" variant="outline" aria-expanded={open} onClick={() => open ? close() : show(true)}>
          <Sparkles className="size-4" />{open ? <><span className="hidden md:inline">{t("assistCollapse")}</span><span className="md:hidden">{t("assistBack")}</span></> : t("assistTitle")}
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className={open ? "hidden min-w-0 flex-1 flex-col md:flex" : "flex min-w-0 flex-1 flex-col"}>{children}</div>
        {open && <aside aria-label={t("assistTitle")} className="flex min-h-0 w-full flex-col border-hairline md:w-2/5 md:border-l">
          <div ref={log} className="flex-1 space-y-4 overflow-y-auto p-5 leading-relaxed wrap-anywhere" aria-live="polite">
            <h2 className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-accent" />{t("assistTitle")}</h2>
            {!history.length && !pending && <p className="text-secondary">{t("assistIntro")}</p>}
            {history.map((turn, i) => <div key={i} className="space-y-3">
              {turn.request && <p className="ml-6 rounded-xl bg-subtle px-4 py-3">{turn.request}</p>}
              <p>{turn.answer}</p>
            </div>)}
            {pending ? <><p>{pending}</p><Button size="sm" variant="outline" onClick={() => {
              active.current?.abort();
              active.current = null;
              edit(pending);
              wait("");
            }}>{t("assistStop")}</Button></> : <>
              {failure && <p role="alert">{failure} {t("assistKept")}</p>}
              {choices.map(choice => <Button key={choice} size="sm" variant="outline" onClick={() => void send(choice)}>{choice}</Button>)}
              {removal && <Button size="sm" variant="danger" onClick={() => {
                confirmRemoval(undefined);
                if (JSON.stringify(removal.expected) !== JSON.stringify(draft.selectedIds)) {
                  record({ request: "", answer: t("assistManual") });
                  return;
                }
                const selectedIds = removal.expected.filter(id => !removal.ids.includes(id));
                remember({ before: { selectedIds: removal.expected, ...undo?.before }, after: { ...(undo?.after ?? draft), selectedIds } });
                write({ selectedIds });
                record({ request: "", answer: t("assistRemoved") });
              }}>{t("assistRemove")} {removal.ids.map(id => presets.find(p => p.id === id)?.name ?? id).join("、")}</Button>}
              {undo && <Button size="sm" variant="outline" onClick={() => {
                const { patch, changed, kept } = reconcile(labels, draft, undo.after, undo.before);
                confirmRemoval(undefined);
                write(patch);
                remember(undefined);
                record({ request: "", answer: feedback(changed, kept, true) });
              }}>{t("assistUndo")}</Button>}
            </>}
          </div>
          <form className="relative m-4 rounded-xl border border-hairline p-3 focus-within:ring-1 focus-within:ring-accent" onSubmit={event => { event.preventDefault(); void send(input); }}>
            {menu && <div className="absolute inset-x-0 bottom-full mb-2 max-h-[40dvh] overflow-auto rounded-lg border border-hairline bg-surface p-2">
              <ComposerExecutionMenuSections presetActionLabel={t("assistReference")} presetMentions={roles} crewMentions={teams} memberMentions={[]} activeIndex={index} onHoverIndex={select} onSelectPreset={insert} onSelectCrew={insert}/>
              {tools.map((tool, i) => <Button key={tool.name} type="button" size="sm" variant={i + roles.length + teams.length === index ? "outline" : "ghost"} onClick={() => insert(tool)}>${tool.name}</Button>)}
              {!options.length && <p>{t("assistNone")}</p>}
            </div>}
            <textarea ref={box} aria-label={t("assistInput")} readOnly={!!pending} className="w-full resize-none bg-transparent outline-none" placeholder={t("assistPlaceholder")} value={input} onChange={event => {
              const value = event.target.value;
              selectReferences(prev => prev.filter(ref => value.split(ref.token).slice(1).some(rest => !rest || /^\s/u.test(rest))));
              edit(value);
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
              <Button disabled={!!pending} type="button" size="sm" variant="ghost" onClick={() => { toggle(!menu); select(0); box.current?.focus(); }}>{t("assistReference")}</Button>
              <Button type="submit" variant="primary" size={failure ? "sm" : "iconSm"} aria-label={failure ? t("assistRetry") : t("assistSend")} disabled={!!pending || !input.trim()}>{failure ? t("assistRetry") : <ArrowUp className="size-4"/>}</Button>
            </div>
          </form>
        </aside>}
      </div>
    </section>
  </div>;
}
