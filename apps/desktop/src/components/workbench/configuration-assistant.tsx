import { useExitPart } from "./configuration-exit";
import { useTranslation } from "react-i18next";
import type { ModelSelection, PresetSkillRef } from "@workloom/contracts";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { JSONContent } from "@tiptap/core";
import { TiptapComposer, type ComposerFocusHandle } from "@/features/thread/tiptap-composer";
import { composerChips } from "@/features/thread/composer-ergonomics";
import { renderMessage } from "@/features/thread/message-markdown";
import type { ComposerCrewMentionCandidate, ComposerPresetMentionCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";

type Fields = { name: string; description: string; prompt?: string; skills?: readonly PresetSkillRef[]; selectedIds?: readonly string[] };
type Reference = { kind: "preset" | "crew" | "skill"; id: string; token: string; skillPath?: string };
type Patch = Partial<Fields>;
export type AssistantRenderer = (editor: ReactNode, draft: Fields, write: (patch: Patch) => void, selection?: ModelSelection, catalog?: { skills: readonly ComposerSkillCandidate[]; cwd: string; source: string }) => ReactNode;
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

export function useAssistantDraft(initial = "") {
  const [input, edit] = useState(initial);
  const [doc, setDoc] = useState<JSONContent>();
  const [undo, remember] = useState<{ before: Patch; after: Fields }>();
  const [choices, choose] = useState<string[]>([]);
  const [removal, confirmRemoval] = useState<{ ids: readonly string[]; expected: readonly string[] }>();
  function reset() {
    edit("");
    setDoc(undefined);
    remember(undefined);
    choose([]);
    confirmRemoval(undefined);
  }
  return { input, edit, doc, setDoc, undo, remember, choices, choose, removal, confirmRemoval, reset };
}

export function ConfigurationAssistant({ source, suspended, requestScope, session, children, embedded, title, initial, expanded, draft, write, ask, presets, crews, skills, exit, history, record }: {
  suspended?: boolean;
  requestScope?: string;
  session?: ReturnType<typeof useAssistantDraft> | undefined;
  source?: ReactNode; embedded?: boolean; children: ReactNode; title: string; initial: string; expanded: boolean; draft: Fields;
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
  const local = useAssistantDraft(initial);
  const { input, edit, doc, setDoc, undo, remember, choices, choose, removal, confirmRemoval } = session ?? local;
  const crew = draft.selectedIds !== undefined;
  const [open, show] = useState(() => expanded && (!crew || window.matchMedia("(min-width: 1024px)").matches));
  const [pending, wait] = useState("");
  useExitPart("assistant", { dirty: Boolean(input || pending || history.length), pending: Boolean(pending) });
  const [failure, fail] = useState("");
  const box = useRef<ComposerFocusHandle>(null);
  const button = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const latest = useRef(draft);
  useLayoutEffect(() => { latest.current = draft; });
  useLayoutEffect(() => () => active.current?.abort(), [requestScope]);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [history, open, pending, failure]);
  function close() {
    show(false);
    button.current?.focus();
  }
  async function send(message: string, messageDoc?: JSONContent) {
    if (!message.trim() || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(message);
    fail("");
    choose([]);
    confirmRemoval(undefined);
    try {
      const references: Reference[] = [];
      for (const chip of composerChips(messageDoc)) {
        const { kind, value, label } = chip;
        if ((kind !== "preset" && kind !== "crew" && kind !== "skill") ||
            typeof value !== "string" || typeof label !== "string") throw new Error(t("assistStale"));
        references.push({ kind, id: value, ...(chip.skillPath && { skillPath: chip.skillPath }), token: (kind === "skill" ? "$" : "@") + label });
      }
      const result = await ask(message, draft, controller.signal, references);
      if (controller.signal.aborted) return;
      edit("");
      setDoc(undefined);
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
  useEffect(() => {
    if (suspended) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.isComposing || event.keyCode === 229 || (embedded && !open)) return;
      if (embedded && event.target instanceof Element && !event.target.closest("[data-configuration]")) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="listbox"],[role="menu"],[aria-expanded="true"][aria-haspopup]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (box.current?.dismissTrigger?.()) return;
      if (open) close();
      else exit();
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open, exit, embedded, suspended]);
  return <div data-configuration={embedded || undefined} className={embedded ? "flex min-h-0 flex-1 flex-col text-sm" : "grid h-dvh place-items-center bg-subtle p-2 text-sm text-primary"}>
    <section className={embedded ? "flex min-h-0 flex-1 flex-col" : "flex h-full max-h-[760px] w-full min-w-0 max-w-[1100px] flex-col overflow-hidden rounded-xl border border-hairline bg-surface"}>
      <header className="flex flex-wrap items-center justify-between gap-1 border-b border-hairline px-3 py-3 sm:px-5">
        {embedded ? <Button size="sm" variant="ghost" onClick={exit}>← {title}</Button> : <h1 className="font-semibold">{title}</h1>}
        {crew && source && <div className="ml-auto">{source}</div>}
        <Button ref={button} size="sm" variant="outline" aria-expanded={open} onClick={() => open ? close() : show(true)}>
          <Sparkles className="size-4" />{open ? <><span className={crew ? "hidden lg:inline" : "hidden md:inline"}>{t("assistCollapse")}</span><span className={crew ? "lg:hidden" : "md:hidden"}>{t("assistBack")}</span></> : t("assistTitle")}
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className={open ? crew ? "hidden min-w-0 flex-1 flex-col lg:flex" : "hidden min-w-0 flex-1 flex-col md:flex" : "flex min-w-0 flex-1 flex-col"}>{!crew && source}{children}</div>
        {open && <aside aria-label={t("assistTitle")} className={crew ? "workspace-pane flex min-h-0 w-full flex-col border-hairline bg-canvas lg:w-[350px] lg:border-l" : "workspace-pane flex min-h-0 w-full flex-col border-hairline md:w-2/5 md:border-l"}>
          <div ref={log} className="flex-1 space-y-4 overflow-y-auto p-5 leading-relaxed wrap-anywhere" aria-live="polite">
            <h2 className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-accent" />{t("assistTitle")}</h2>
            {!history.length && !pending && <p className="text-secondary">{t("assistIntro")}</p>}
            {history.map((turn, i) => <div key={i} className="space-y-3">
              {turn.request && renderMessage({ instance: "configuration", messageId: "q" + i, role: "user", text: turn.request })}
              {renderMessage({ instance: "configuration", messageId: "a" + i, role: "assistant", text: turn.answer })}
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
          <div className="relative m-4">
            <TiptapComposer referenceOnly inputId="configuration-input" editorRef={box}
              value={pending ? "" : input} chipDoc={pending ? undefined : doc}
              placeholder={t("assistPlaceholder")} disabled={!!pending}
              fileState={{ status: "ready", items: [] }} commands={[]} skills={skills}
              presetMentions={presets} crewMentions={crews}
              onChange={(text, chips) => { edit(text); setDoc(chips); }}
              onSubmit={({ prompt, chipDoc }) => void send(prompt, chipDoc)}
              footerLeft={<>
                <Button disabled={!!pending} size="sm" variant="ghost" onClick={() => box.current?.insertTrigger?.("@")}>{t("assistReference")}</Button>
                <Button disabled={!!pending} size="sm" variant="ghost" onClick={() => box.current?.insertTrigger?.("$")}>$ Skill</Button>
              </>}
              primaryAction={submit => <Button variant="primary" size={failure ? "sm" : "iconSm"}
                aria-label={failure ? t("assistRetry") : t("assistSend")} disabled={!!pending || !input.trim()}
                onClick={() => submit()}>{failure ? t("assistRetry") : <ArrowUp className="size-4"/>}</Button>}
            />
          </div>
        </aside>}
      </div>
    </section>
  </div>;
}
