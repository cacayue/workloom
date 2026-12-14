import type { DelegationResultView, DelegationSummary, DelegationTarget } from "@workloom/contracts";
import { Users } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DelegationDrawerView } from "@/features/inspector/delegation-drawer-view";
import { InspectorPanel } from "@/features/inspector/inspector-panel";
import type { ComposerAgentCandidate, ComposerFileSearchState } from "@/features/thread/composer-trigger";
import { DelegationConversation, type DelegationEvent } from "@/features/thread/delegation-inline-card";
import { DelegationMember, type MemberActions, type MemberView } from "@/features/thread/delegation-member";
import { DelegationTargetChip } from "@/features/thread/delegation-target-chip";
import { TiptapComposer } from "@/features/thread/tiptap-composer";
import { isDelegationActive } from "@/lib/delegation-format";
import { useBreakpoint, useOverlayFocus } from "./use-overlay-focus";

interface Props extends MemberActions {
  title: string;
  project: string;
  model: string;
  tasks: readonly DelegationSummary[];
  events: readonly DelegationEvent[];
  results: Readonly<Record<string, DelegationResultView>>;
  conversations: Readonly<Record<string, MemberView>>;
  cancellingIds: ReadonlySet<string>;
  onCancel: (id: string) => void;
  onSend: (text: string, target: DelegationTarget | undefined) => void;
  agents: readonly ComposerAgentCandidate[];
  fileState: ComposerFileSearchState;
  initialTask?: string | undefined;
  initialLocation?: "main" | "panel" | "closed" | undefined;
  initialText?: string | undefined;
  initialAgent?: ComposerAgentCandidate | undefined;
}

export function DelegationWorkbench({
  title, project, model, tasks, events, agents, fileState, results, conversations, cancellingIds,
  onCancel, onFollowUp, onRespond, onRetry, onSend, initialTask, initialAgent,
  initialLocation = "panel", initialText = "",
}: Props) {
  const { t } = useTranslation("workbench");
  const [viewport] = useState(() => window.matchMedia("(width < 1024px)"));
  const narrow = useBreakpoint(viewport);
  const [location, setLocation] = useState(initialLocation);
  const [selectedId, setSelectedId] = useState(initialTask);
  const [agent, setAgent] = useState(initialAgent);
  const [text, setText] = useState(initialText);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const returnFocus = useRef<HTMLElement | null>(null);
  const membersButton = useRef<HTMLButtonElement>(null);
  const members = new Map<string, DelegationSummary>();
  for (const task of tasks) {
    const current = members.get(task.childThreadId);
    if (!current || Date.parse(task.createdAt) > Date.parse(current.createdAt)) members.set(task.childThreadId, task);
  }
  const list = [...members.values()];
  const selected = tasks.find(task => task.id === selectedId) ?? list[0];
  const view = selected && conversations[selected.childThreadId];
  const active = list.filter(task => isDelegationActive(task.status));
  const pending = list.flatMap(task => {
    const member = conversations[task.childThreadId];
    return member?.status === "ready" ? member.snapshot.pendingRequests.filter(request => request.attemptId && request.attemptId === task.boundAttemptId).map(request => ({ request, task })) : [];
  });
  const modal = narrow && location === "panel";
  function close() {
    setLocation("closed");
    requestAnimationFrame(() => {
      const target = returnFocus.current;
      if (target?.isConnected) target.focus();
      else membersButton.current?.focus();
    });
  }
  function open(id?: string) {
    if (document.activeElement instanceof HTMLButtonElement) returnFocus.current = document.activeElement;
    if (id) setSelectedId(id);
    setLocation("panel");
  }
  useOverlayFocus(modal ? "thread-inspector-panel" : null, close);
  const member = <DelegationDrawerView members={list} selected={selected} main={location === "main"}
    onSelect={setSelectedId} onBack={close} onDock={() => setLocation(location === "main" ? "panel" : "main")}>
    {selected && <DelegationMember key={selected.childThreadId} task={selected} view={view ?? { status: "loading" }}
      result={results[selected.id]} draft={drafts[selected.childThreadId] ?? ""}
      onDraft={value => setDrafts(previous => ({ ...previous, [selected.childThreadId]: value }))}
      onRespond={onRespond} onFollowUp={onFollowUp} onRetry={onRetry} onBack={close} />}
  </DelegationDrawerView>;

  return <div className="relative flex h-dvh min-h-0 w-full overflow-hidden bg-surface text-primary">
    {location === "main" ? member : <>
      <main className="flex min-w-0 flex-1 flex-col" inert={modal}>
        <header className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-1 border-b border-hairline bg-canvas px-3 py-1">
          <h1 data-i18n-preserve className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h1>
          <div className="flex shrink-0 items-center gap-2">
            {pending.length > 0 && <Button size="sm" className="text-amber" onClick={() => open(pending[0]?.task.id)}>
              {t("delegationPending", { count: pending.length })}
            </Button>}
            <button ref={membersButton} type="button" aria-expanded={location === "panel"} aria-controls="thread-inspector-panel"
              className="flex min-h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs text-secondary hover:bg-hover hover:text-primary"
              onClick={() => location === "panel" ? close() : open()}>
              <Users aria-hidden="true" className="size-4" />
              {active.length ? t("delegationRunningCount", { count: active.length }) : t("delegationListHeading")}
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[800px] space-y-5 px-4 py-6 text-sm leading-relaxed">
            <DelegationConversation events={events} tasks={tasks} results={results}
              cancellingIds={cancellingIds} selectedId={location === "panel" ? selected?.id ?? null : null}
              onInspect={open} onCancel={onCancel} />
          </div>
        </div>
        <footer className="shrink-0 p-3">
          <TiptapComposer value={text} initialText={initialText} projectName={project}
            agents={agents} fileState={fileState} onChange={setText} onSelectAgent={setAgent}
            footerRight={<span data-i18n-preserve className="truncate px-2 text-xs text-secondary">{model}</span>}
            onSubmit={prompt => {
              onSend(prompt, agent?.selection);
              setText("");
              setAgent(undefined);
            }}
            delegationBanner={agent && <DelegationTargetChip target={agent.selection} driver={agent.driver}
              displayLabel={[agent.instanceLabel, agent.modelLabel, agent.optionLabel].filter(Boolean).join(" · ")}
              onClear={() => setAgent(undefined)} />} />
        </footer>
      </main>
      {modal && <button type="button" tabIndex={-1} className="absolute inset-0 bg-overlay" aria-label={t("delegationBack")} onClick={close} />}
      <InspectorPanel open={location === "panel"} modal={modal} width={484}
        tabs={[{ id: "delegation:thread", kind: "delegation", title: t("delegationListHeading") }]}
        activeTabId="delegation:thread" fileContents={{}} onSelectTab={() => setLocation("panel")}
        onCloseTab={close} onClosePanel={close} onChangeViewMode={() => {}}
        delegationContent={location === "panel" ? member : null} />
    </>}
  </div>;
}
