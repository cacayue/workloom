import { MessageDialog } from "@/components/ui/action-dialogs";
import { useExitPart } from "./configuration-exit";
import { useTranslation } from "react-i18next";
import type { ModelSelection, PresetSkillRef, ServerProvider } from "@workloom/contracts";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { JSONContent } from "@tiptap/core";
import { UnifiedComposer } from "@/features/thread/composer";
import { QueueTray } from "@/features/thread/queue-tray";
import type { ComposerFocusHandle } from "@/features/thread/tiptap-composer";
import { composerChips } from "@/features/thread/composer-ergonomics";
import { ConversationMessages } from "@/features/thread/conversation-stream";
import type { DisplayMessage } from "@/features/thread/message-markdown";
import type { ComposerCrewMentionCandidate, ComposerPresetMentionCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";

export class ConfigurationIssue extends Error {
  readonly key: "assistModel" | "assistStale" | "assistFailed";
  constructor(key: ConfigurationIssue["key"]) {
    super(key);
    this.key = key;
  }
}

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

type Message = { prompt: string; chipDoc: JSONContent | undefined };
type Queued = Message & { id: string; sourceKind: "user" };

export function useAssistantDraft(initial = "") {
  const [queue, setQueue] = useState<Queued[]>([]);
  const [editing, revise] = useState<Queued>();
  const [paused, pause] = useState(false);
  const [retry, retain] = useState<Message>();
  const [model, selectModel] = useState<ModelSelection>();
  const [input, edit] = useState(initial);
  const [doc, setDoc] = useState<JSONContent>();
  const [undo, remember] = useState<{ before: Patch; after: Fields }>();
  const [choices, choose] = useState<string[]>([]);
  const [removal, confirmRemoval] = useState<{ ids: readonly string[]; expected: readonly string[] }>();
  function reset() {
    setQueue([]);
    revise(undefined);
    pause(false);
    retain(undefined);
    selectModel(undefined);
    edit("");
    setDoc(undefined);
    remember(undefined);
    choose([]);
    confirmRemoval(undefined);
  }
  return { queue, setQueue, editing, revise, paused, pause, retry, retain, model, selectModel, input, edit, doc, setDoc, undo, remember, choices, choose, removal, confirmRemoval, reset };
}

export function ConfigurationAssistant({ source, providers = [], selection, suspended, requestScope, session, children, embedded, title, initial, expanded, draft, write, ask, presets, crews, skills, exit, history, record }: {
  providers?: readonly ServerProvider[];
  selection?: ModelSelection | undefined;
  suspended?: boolean;
  requestScope?: string;
  session?: ReturnType<typeof useAssistantDraft> | undefined;
  source?: ReactNode; embedded?: boolean; children: ReactNode; title: string; initial: string; expanded: boolean; draft: Fields;
  write: (patch: Patch) => void; ask: (message: string, snapshot: Fields, signal: AbortSignal, references: Reference[], preview: (text: string) => void, selectedModel: ModelSelection | undefined) => Promise<Reply>;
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
  const { queue, setQueue, editing, revise, paused, pause, retry, retain, model, selectModel } = session ?? local;
  const [modelOpen, showModel] = useState(false);
  const crew = draft.selectedIds !== undefined;
  const [open, show] = useState(() => expanded && (!crew || window.matchMedia("(min-width: 1024px)").matches));
  const [pending, wait] = useState<{ message: string; start: string; text: string }>();
  const messages: DisplayMessage[] = [];
  function append(request: string, answer: string, streaming = false) {
    const instance = "configuration";
    const id = messages.length;
    if (request) messages.push({ instance, messageId: "q" + id, role: "user", text: request });
    messages.push({ instance, messageId: "a" + id, role: "assistant", text: answer, streaming });
  }
  for (const turn of history) append(turn.request, turn.answer);
  if (pending) append(pending.message, pending.text, true);
  useExitPart("assistant", { dirty: Boolean(input || pending || history.length || queue.length || retry), pending: Boolean(pending) });
  const [proposal, propose] = useState<{ scope: typeof requestScope; before: Fields; patch: Patch; removeIds: Reply["removeIds"] }>();
  const [interrupted, inspect] = useState(false);
  const [failure, fail] = useState("");
  const box = useRef<ComposerFocusHandle>(null);
  const button = useRef<HTMLButtonElement>(null);
  const follow = useRef(true);
  const log = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const latest = useRef(draft);
  useLayoutEffect(() => { latest.current = draft; });
  useLayoutEffect(() => () => {
    if (active.current) {
      active.current.abort();
      active.current = null;
      pause(true);
      wait(undefined);
    }
  }, [requestScope, pause]);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);
  useLayoutEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history, open, pending, failure]);
  function close() {
    show(false);
    button.current?.focus();
  }
  async function send(message: string, messageDoc?: JSONContent) {
    if (!message.trim() || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    follow.current = true;
    retain({ prompt: message, chipDoc: messageDoc });
    pause(false);
    wait({ message, start: new Date().toISOString(), text: "" });
    fail("");
    choose([]);
    confirmRemoval(undefined);
    try {
      const references: Reference[] = [];
      for (const chip of composerChips(messageDoc)) {
        const { kind, value, label } = chip;
        if ((kind !== "preset" && kind !== "crew" && kind !== "skill") ||
            typeof value !== "string" || typeof label !== "string") throw new ConfigurationIssue("assistStale");
        references.push({ kind, id: value, ...(chip.skillPath && { skillPath: chip.skillPath }), token: (kind === "skill" ? "$" : "@") + label });
      }
      const result = await ask(message, draft, controller.signal, references, text => {
        if (!controller.signal.aborted) wait(prev => prev && { ...prev, text });
      }, model ?? selection);
      if (controller.signal.aborted) return;
      retain(undefined);
      const { patch, changed, kept } = reconcile(labels, latest.current, draft, result.patch ?? {});
      if (changed.length) {
        propose({ scope: requestScope, before: draft, patch, removeIds: result.removeIds });
      } else if (result.removeIds?.length && draft.selectedIds && !kept.includes(labels.selectedIds)) {
        confirmRemoval({ ids: result.removeIds, expected: draft.selectedIds });
      }
      choose(result.choices ?? []);
      const answer = (changed.length ? t("assistProposal", { fields: changed.join(", ") }) : "") + feedback([], kept) + (result.note ?? "");
      record({ request: message, answer: answer || t("assistSame") });
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof ConfigurationIssue) fail(t(error.key));
        else inspect(true);
        pause(true);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        wait(undefined);
      }
    }
  }
  const dispatch = useEffectEvent((head: Queued) => {
    if (active.current) return;
    setQueue(items => items.filter(item => item.id !== head.id));
    void send(head.prompt, head.chipDoc);
  });
  useEffect(() => {
    if (!proposal && !pending && !paused && !editing && !suspended && !choices.length && !removal && queue[0]) dispatch(queue[0]);
  }, [proposal, pending, paused, editing, suspended, choices, removal, queue]);

  function submit({ prompt, chipDoc }: Message) {
    if (!prompt.trim()) return;
    if (editing) {
      setQueue(items => items.map(item => item.id === editing.id ? { ...item, prompt, chipDoc } : item));
      revise(undefined);
      return;
    }
    edit("");
    setDoc(undefined);
    if (pending || proposal || (queue.length && !choices.length && !removal)) {
      const item: Queued = { id: crypto.randomUUID(), sourceKind: "user", prompt, chipDoc };
      setQueue(items => [...items, item]);
    } else void send(prompt, chipDoc);
  }
  const value = editing?.prompt ?? input;
  const tray = queue.length ? <QueueTray className="max-h-[30vh] overflow-y-auto" items={queue} canSteer={false}
    queueState={paused ? "paused" : "active"} queuePauseReason={paused ? "user_stop" : null}
    editingInputId={editing?.id} onCancelEdit={() => revise(undefined)}
    onResumeQueue={() => pause(false)}
    onEdit={id => { revise(queue.find(item => item.id === id)); box.current?.focus(); }}
    onCancel={id => setQueue(items => items.filter(item => item.id !== id))}
    onReorder={(id, index) => {
      const next = [...queue];
      const [item] = next.splice(next.findIndex(entry => entry.id === id), 1);
      if (item) next.splice(index, 0, item);
      setQueue(next);
    }} /> : null;
  useEffect(() => {
    if (suspended || modelOpen || interrupted) return;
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
  }, [open, exit, embedded, suspended, modelOpen, interrupted]);
  return <div data-configuration={embedded || undefined} className={embedded ? "flex min-h-0 flex-1 flex-col text-sm" : "grid h-dvh place-items-center bg-subtle p-2 text-sm text-primary"}>
    <MessageDialog open={interrupted} title={t("assistTitle")} description={[t("assistInterrupted"), retry?.prompt].join("\n")}
      closeLabel={t("outcomeClose")} onClose={() => inspect(false)} />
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
          <div ref={log} onScroll={({ currentTarget: el }) => {
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
          }} className="flex-1 space-y-4 overflow-y-auto p-5 leading-relaxed wrap-anywhere" aria-live="polite">
            <h2 className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-accent" />{t("assistTitle")}</h2>
            {!history.length && !pending && <p className="text-secondary">{t("assistIntro")}</p>}
            <ConversationMessages messages={messages} startedAt={pending?.start} />
            {pending ? <><Button size="sm" variant="outline" onClick={() => {
              active.current?.abort();
              fail(t("assistStopped"));
              active.current = null;
              pause(true);
              wait(undefined);
            }}>{t("assistStop")}</Button></> : <>
              {failure && <p role="alert">{failure} {t("assistKept")}</p>}
              {retry && <Button size="sm" variant="outline" onClick={() => {
                if (failure) void send(retry.prompt, retry.chipDoc);
                else inspect(true);
              }}>{t(failure ? "assistRetry" : "assistReview")} · {retry.prompt.slice(0, 42)}</Button>}
              {proposal && <>
                <p className="whitespace-pre-wrap">{Object.entries(proposal.patch).map(([key, value]) =>
                  labels[key as keyof Fields] + ": " + (Array.isArray(value) ? value.map(item => typeof item === "string" ? presets.find(p => p.id === item)?.name ?? item : item.name).join(", ") : value)).join("\n")}</p>
                <Button size="sm" variant="ink" disabled={proposal.scope !== requestScope} onClick={() => {
                  const { patch, changed, kept } = reconcile(labels, draft, proposal.before, proposal.patch);
                  propose(undefined);
                  if (changed.length) {
                    const before = Object.fromEntries(Object.keys(patch).map(key => [key, draft[key as keyof Fields]]));
                    remember({ before, after: { ...draft, ...patch } });
                    write(patch);
                  }
                  if (proposal.removeIds?.length && draft.selectedIds && !kept.includes(labels.selectedIds)) {
                    confirmRemoval({ ids: proposal.removeIds, expected: patch.selectedIds ?? draft.selectedIds });
                  }
                  record({ request: "", answer: feedback(changed, kept) || t("assistSame") });
                }}>{t("assistApply")}</Button>
                <Button size="sm" onClick={() => propose(undefined)}>{t("assistSkip")}</Button>
              </>}
              {!proposal && choices.map(choice => <Button key={choice} size="sm" variant="outline" onClick={() => void send(choice)}>{choice}</Button>)}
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
              {!proposal && undo && <Button size="sm" variant="outline" onClick={() => {
                const { patch, changed, kept } = reconcile(labels, draft, undo.after, undo.before);
                confirmRemoval(undefined);
                write(patch);
                remember(undefined);
                record({ request: "", answer: feedback(changed, kept, true) });
              }}>{t("assistUndo")}</Button>}
            </>}
          </div>
          <div className="relative m-4">
            <UnifiedComposer editor={{
              referenceOnly: true, inputId: "configuration-input", editorRef: box,
              value, chipDoc: editing ? editing.chipDoc : doc, queueTray: tray,
              placeholder: t("assistPlaceholder"), disabled: false,
              fileState: { status: "ready", items: [] }, commands: [], skills,
              presetMentions: presets, crewMentions: crews,
              onChange: (text, chips) => {
                if (editing) revise({ ...editing, prompt: text, chipDoc: chips });
                else { edit(text); setDoc(chips); }
              },
              onSubmit: ({ prompt, chipDoc }) => submit({ prompt, chipDoc }),
            }} picker={{
              providers, selection: model ?? selection, open: modelOpen, setOpen: showModel,
              onChange: selectModel, disabled: Boolean(proposal || pending || queue.length), loading: false,
              capabilities: { preference: "queue", restore: option => option },
            }} primary={{ mode: !value.trim() ? "blocked" : editing ? "edit_save" : pending || proposal || (queue.length && !choices.length && !removal) ? "queue" : "send" }}
              inputFeedback={<>
                <Button size="sm" variant="ghost" aria-label={t("assistReference")} onClick={() => box.current?.insertTrigger?.("@")}>@</Button>
                <Button size="sm" variant="ghost" onClick={() => box.current?.insertTrigger?.("$")}>$ Skill</Button>
              </>}
            />
          </div>
        </aside>}
      </div>
    </section>
  </div>;
}
