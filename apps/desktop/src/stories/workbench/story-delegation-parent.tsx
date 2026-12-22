import type { DelegationResultView, DelegationSummary, ModelSelection, Project, PromptFragment, ServerProvider } from "@workloom/contracts";
import { useState } from "react";
import type { ComposerAgentCandidate, ComposerFileSearchState } from "@/features/thread/composer-trigger";
import { DelegationConversation, type DelegationEvent } from "@/features/thread/delegation-inline-card";
import { extractPromptFragments } from "@/features/thread/composer-ergonomics";
import { UnifiedComposer, type UnifiedComposerTeamTrigger } from "@/features/thread/composer";
import { DraftHeroLayout } from "@/features/thread/draft-hero-layout";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import type { DelegationRequests } from "@/lib/delegation-format";

export interface StoryDelegationParentProps {
  project: Project | undefined;
  providers: readonly ServerProvider[];
  model: ModelSelection | undefined;
  tasks: readonly DelegationSummary[];
  events: readonly DelegationEvent[];
  results: Readonly<Record<string, DelegationResultView>>;
  cancellingIds: ReadonlySet<string>;
  requests: DelegationRequests;
  agents: readonly ComposerAgentCandidate[];
  fileState: ComposerFileSearchState;
  initialText?: string | undefined;
  team?: UnifiedComposerTeamTrigger | undefined;
  content?: React.ReactNode;
  dock: React.ReactNode;
  onInspect: (id: string) => void;
  onCancel?: ((id: string) => void) | undefined;
  onSend?: ((text: string, promptFragments: readonly PromptFragment[] | undefined, selection: ModelSelection) => void) | undefined;
}

export function StoryDelegationParent({
  project,
  providers,
  model,
  tasks,
  events,
  results,
  cancellingIds,
  requests,
  agents,
  fileState,
  initialText = "",
  team,
  content,
  dock,
  onInspect,
  onCancel,
  onSend,
}: StoryDelegationParentProps) {
  const [draft, setDraft] = useState<{ text: string; doc?: TiptapComposerProps["chipDoc"] }>({ text: initialText });
  const [selection, setSelection] = useState(model);
  const [modelOpen, setModelOpen] = useState(false);

  function submit(_invert: boolean, prompt = draft.text) {
    if (!prompt.trim() || !selection || !onSend) return;
    const promptFragments = draft.doc ? extractPromptFragments(draft.doc) : undefined;
    onSend(prompt, promptFragments, selection);
    setDraft({ text: "" });
  }

  return (
    <DraftHeroLayout
      active={false}
      conversation={
        <div data-reading-viewport="" className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="@container mx-auto w-full max-w-[792px] space-y-4 px-4 py-5 text-sm leading-relaxed">
            {content}
            <DelegationConversation
              requests={requests}
              events={events}
              tasks={tasks}
              results={results}
              cancellingIds={cancellingIds}
              onInspect={onInspect}
              onCancel={onCancel}
            />
          </div>
        </div>
      }
      composerLead={dock}
      composer={
        <UnifiedComposer
          team={team}
          editor={{
            inputId: "message-input",
            value: draft.text,
            initialText: draft.text,
            chipDoc: draft.doc,
            projectName: project?.name,
            disabled: false,
            fileState,
            agents,
            onChange: (text, doc) => setDraft({ text, doc }),
            onSubmit: (_, invert) => submit(!!invert),
          }}
          picker={{
            providers,
            selection,
            open: modelOpen,
            setOpen: setModelOpen,
            onChange: setSelection,
            disabled: false,
            loading: false,
            capabilities: { preference: "queue", changePreference: () => {}, restore: value => value },
          }}
          primary={{ mode: !onSend || !draft.text.trim() ? "blocked" : "send", canSteer: false, onAction: submit }}
          context={{
            project,
            projects: project ? [project] : [],
            projectsRead: true,
            selectedProjectId: project?.id ?? null,
            slots: [],
            slotsLoading: false,
            selectedSlotId: null,
            contextDisabled: true,
            sending: false,
            mode: "approval-required",
            supported: ["approval-required"],
            allowed: ["approval-required"],
            onProject: () => {},
            onSlot: () => {},
            onMode: () => {},
          }}
        />
      }
    />
  );
}
