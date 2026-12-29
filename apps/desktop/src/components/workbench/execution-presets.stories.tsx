import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  CODEX_REASONING_OPTION_ID,
  executionTargetKey,
  threadsContract,
  type AgentPreset,
  type Crew,
  type ModelSelection,
  type PresetRepairPath,
} from "@workloom/contracts";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { i18n } from "@/i18n/start";
import { formatDelegationTarget } from "@/lib/delegation-format";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import type { PresetWorkbenchEvent } from "@/stories/workbench/presets-conversation-stream";
import type { TeamModalSubview, TeamModalTab } from "./execution-team-dialog";
import {
  BROKEN_MENTIONS_DOC,
  CREW_MENTION_DRAFT_DOC,
  createStoryMemberData,
  INITIAL_CREWS,
  INITIAL_PRESETS,
  MENTIONS_SAMPLE_DOC,
  resolveStoryTarget,
  STORY_AGENTS,
  STORY_FILES,
  STORY_PROJECTS,
  STORY_PROVIDERS,
  STORY_SKILLS,
  validateCatalogSnapshot,
  validateDeleteCrew,
  validateSaveCrew,
  validateSavePreset,
} from "./execution-presets-fixtures";
import { ExecutionPresetsWorkbench } from "@/stories/workbench/execution-presets-workbench";

interface StoryArgs {
  readonly title?: string;
  readonly initialDraft?: boolean;
  readonly initialMainPresetId?: string | null;
  readonly initialSelection?: ModelSelection;
  readonly initialText?: string;
  readonly initialChipDoc?: typeof MENTIONS_SAMPLE_DOC;
  readonly initialCrewMix?: CrewMixSelection;
  readonly initialTeamModalOpen?: boolean;
  readonly initialTeamModalTab?: TeamModalTab;
  readonly initialTeamModalSubview?: TeamModalSubview;
  readonly initialCrewAdjusting?: boolean;
  readonly initialMoreMenuPresetId?: string;
  readonly initialMoreMenuCrewId?: string;
  readonly initialEditorPresetId?: string;
  readonly initialEditorCrewId?: string;
  readonly initialCrewConfirmDelete?: boolean;
  readonly initialEditorCreate?: boolean;
  readonly initialRepairContext?: PresetRepairPath;
  readonly catalogStatus?: "ready" | "loading" | "error";
  readonly emptyData?: boolean;
}

const DEFAULT_SELECTION: ModelSelection = {
  instanceId: "codex-main",
  model: "gpt-5.4",
  options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }],
};

function ExecutionPresetsStory(args: StoryArgs) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const [presets, setPresets] = useState<readonly AgentPreset[]>(() => (args.emptyData ? [] : INITIAL_PRESETS));
  const [crews, setCrews] = useState<readonly Crew[]>(() => (args.emptyData ? [] : INITIAL_CREWS));
  const [catalogStatus, setCatalogStatus] = useState<"ready" | "loading" | "error">(args.catalogStatus ?? "ready");
  const [memberState] = useState(() => createStoryMemberData());
  const [events, setEvents] = useState<readonly PresetWorkbenchEvent[]>(() => (args.emptyData || args.initialDraft ? [] : memberState.events));
  const [snapshots, setSnapshots] = useState(memberState.conversations);

  const catalog = validateCatalogSnapshot(presets, crews, STORY_PROVIDERS);
  const project = STORY_PROJECTS[0]!;

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ExecutionPresetsWorkbench
          title={args.title ?? "Orders · 订单导出与编排"}
          project={project}
          projects={STORY_PROJECTS}
          providers={STORY_PROVIDERS}
          defaultSelection={DEFAULT_SELECTION}
          presets={presets}
          presetSummaries={catalog.presetSummaries}
          crews={catalog.crewSummaries}
          crewDetails={catalog.crewDetails}
          catalogStatus={catalogStatus}
          catalogError={catalogStatus === "error" ? "读取本地目录超时，请重试" : undefined}
          onRetryCatalog={() => setCatalogStatus("ready")}
          members={args.emptyData ? [] : memberState.members}
          tasks={args.emptyData ? [] : memberState.tasks}
          events={events}
          results={memberState.results}
          conversations={snapshots}
          requests={[]}
          cancellingIds={new Set()}
          onCancel={() => {}}
          agents={STORY_AGENTS}
          availableSkills={STORY_SKILLS}
          availableFiles={STORY_FILES}
          fileState={{ status: "ready", items: STORY_FILES }}
          resolveTarget={input => resolveStoryTarget(input, presets, STORY_PROVIDERS, project.id)}
          onSavePreset={async body => {
            const saved = validateSavePreset(body, presets);
            setPresets(prev => {
              const exists = prev.some(item => item.id === saved.id);
              return exists ? prev.map(item => (item.id === saved.id ? saved : item)) : [saved, ...prev];
            });
            return saved;
          }}
          onDeletePreset={async presetId => {
            setPresets(prev => prev.filter(item => item.id !== presetId));
          }}
          onSaveCrew={async body => {
            const saved = validateSaveCrew(body, crews);
            setCrews(prev => {
              const exists = prev.some(item => item.id === saved.id);
              return exists ? prev.map(item => (item.id === saved.id ? saved : item)) : [saved, ...prev];
            });
            return saved;
          }}
          onDeleteCrew={async crewId => {
            validateDeleteCrew(crewId);
            setCrews(prev => prev.filter(item => item.id !== crewId));
          }}
          onSendMessage={payload => {
            const body = {
              commandId: crypto.randomUUID(),
              prompt: payload.prompt,
              selection: payload.selection,
              policy: { runtimeMode: payload.runtimeMode, interactionMode: "default" as const },
              ...(payload.promptFragments?.length && { promptFragments: payload.promptFragments }),
            };
            if (events.length === 0) {
              threadsContract.launch["~orpc"].inputSchema!.parse({
                body: { ...body, threadId: "thread-new", binding: { projectId: project.id, worktreeId: null } },
              });
            } else {
              threadsContract.send["~orpc"].inputSchema!.parse({
                params: { threadId: "thread-main" },
                body,
              });
            }
            const mentionLabels = payload.mentions.map(ref => {
              if (ref.kind === "preset") {
                return { kind: ref.kind, id: ref.presetId, label: presets.find(p => p.id === ref.presetId)?.name ?? ref.presetId };
              }
              if (ref.kind === "crew") {
                return { kind: ref.kind, id: ref.crewId, label: crews.find(c => c.id === ref.crewId)?.name ?? ref.crewId };
              }
              if (ref.kind === "target") {
                return { kind: ref.kind, id: executionTargetKey(ref.target), label: formatDelegationTarget(ref.target) };
              }
              return { kind: ref.kind, id: ref.childThreadId, label: memberState.members.find(m => m.childThreadId === ref.childThreadId)?.displayName ?? ref.childThreadId };
            });
            setEvents(prev => [
              ...prev,
              {
                kind: "preset_user_message",
                meta: {
                  id: crypto.randomUUID(),
                  prompt: payload.prompt,
                  mentions: payload.mentions,
                  mentionLabels,
                  mainPresetName: payload.mainPresetId ? presets.find(p => p.id === payload.mainPresetId)?.name : undefined,
                  overrideSummary: payload.overrideSummary,
                  selectionLabel: formatDelegationTarget(payload.selection),
                  instance: payload.selection.instanceId,
                },
              },
            ]);
          }}
          onFollowUp={async command => {
            const { body } = threadsContract.sendFollowUp["~orpc"].inputSchema!.parse({
              params: { threadId: "thread-main" },
              body: command,
            });
            const view = snapshots[body.childThreadId];
            if (view?.status === "ready") {
              const at = new Date().toISOString();
              setSnapshots(prev => ({
                ...prev,
                [body.childThreadId]: {
                  ...view,
                  snapshot: threadsContract.snapshot["~orpc"].outputSchema!.parse({
                    ...view.snapshot,
                    inputs: [...(view.snapshot.inputs ?? []), {
                      id: body.commandId, sourceKind: "user", status: "queued", targetRunId: null,
                      deliveryMode: body.deliveryMode ?? "queue", position: view.snapshot.inputs?.length ?? 0,
                      threadId: body.childThreadId, prompt: body.prompt, continuation: null,
                      attachments: [], selection: null, policy: null, lastPreflightError: null, createdAt: at, updatedAt: at,
                    }],
                  }),
                },
              }));
            }
            return { inputId: body.commandId };
          }}
          onRespond={async () => {}}
          onRetry={() => {}}
          initialDraft={args.initialDraft}
          initialMainPresetId={args.initialMainPresetId}
          initialSelection={args.initialSelection}
          initialText={args.initialText}
          initialChipDoc={args.initialChipDoc}
          initialCrewMix={args.initialCrewMix}
          initialTeamModalOpen={args.initialTeamModalOpen}
          initialTeamModalTab={args.initialTeamModalTab}
          initialTeamModalSubview={args.initialTeamModalSubview}
          initialCrewAdjusting={args.initialCrewAdjusting}
          initialMoreMenuPresetId={args.initialMoreMenuPresetId}
          initialMoreMenuCrewId={args.initialMoreMenuCrewId}
          initialEditorPresetId={args.initialEditorPresetId}
          initialEditorCrewId={args.initialEditorCrewId}
          initialCrewConfirmDelete={args.initialCrewConfirmDelete}
          initialEditorCreate={args.initialEditorCreate}
          initialRepairContext={args.initialRepairContext}
        />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Workbench/ExecutionPresets",
  component: ExecutionPresetsStory,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ExecutionPresetsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DefaultWorkbench: Story = {
  args: { initialDraft: false },
};

export const MainThreadPresetLaunch: Story = {
  args: {
    initialDraft: true,
    initialMainPresetId: "preset-arch-review",
    initialSelection: {
      instanceId: "codex-main",
      model: "gpt-5.4",
      options: [{ id: CODEX_REASONING_OPTION_ID, value: "medium" }],
    },
    initialText: "请先审校 M1.8 F2-B 的契约边界与异常恢复",
  },
};

export const PresetsModalOpen: Story = {
  args: {
    initialDraft: true,
    initialMainPresetId: "preset-arch-review",
    initialTeamModalOpen: true,
    initialTeamModalTab: "presets",
    initialTeamModalSubview: "list",
  },
};

export const PresetsMoreMenuOpen: Story = {
  args: {
    initialDraft: true,
    initialMainPresetId: "preset-arch-review",
    initialTeamModalOpen: true,
    initialTeamModalTab: "presets",
    initialTeamModalSubview: "list",
    initialMoreMenuPresetId: "preset-root-cause",
  },
};

export const PresetCreateFlow: Story = {
  args: {
    initialDraft: true,
    initialTeamModalOpen: true,
    initialTeamModalTab: "presets",
    initialTeamModalSubview: "preset-editor",
    initialEditorCreate: true,
  },
};

export const PresetManagerAndEditor: Story = {
  args: {
    initialDraft: true,
    initialTeamModalOpen: true,
    initialTeamModalTab: "presets",
    initialTeamModalSubview: "preset-editor",
    initialEditorPresetId: "preset-arch-review",
  },
};

export const CrewListModalOpen: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "list",
    initialCrewAdjusting: false,
  },
};

export const CrewMixAndSaveAs: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "list",
    initialCrewAdjusting: true,
    initialCrewMix: {
      baseCrewId: "crew-release-check",
      selectedPresetIds: ["preset-arch-review", "preset-ui-audit"],
    },
  },
};

export const CrewSaveAsModal: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "crew-save-as",
    initialCrewMix: {
      baseCrewId: "crew-release-check",
      selectedPresetIds: ["preset-arch-review", "preset-ui-audit"],
    },
  },
};

export const CrewMoreMenuOpen: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "list",
    initialMoreMenuCrewId: "crew-release-check",
  },
};

export const CrewEditRepairAndDeleteConfirm: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "crew-editor",
    initialEditorCrewId: "crew-with-missing",
  },
  play: async () => {
    const ui = within(document.body);
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("crewEditorReplaceAction") }));
    await ui.findByText(i18n.t("crewEditorReplaceHeading"));
  },
};

export const CrewDeleteConfirmFocused: Story = {
  args: {
    initialDraft: false,
    initialChipDoc: CREW_MENTION_DRAFT_DOC,
    initialCrewMix: {
      baseCrewId: "crew-release-check",
      selectedPresetIds: ["preset-arch-review", "preset-root-cause", "preset-ui-audit"],
    },
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "crew-editor",
    initialEditorCrewId: "crew-release-check",
    initialCrewConfirmDelete: true,
  },
};

export const CrewDeletedDraftInvalidation: Story = {
  args: {
    initialDraft: false,
    initialChipDoc: CREW_MENTION_DRAFT_DOC,
    initialCrewMix: {
      baseCrewId: "crew-release-check",
      selectedPresetIds: ["preset-arch-review", "preset-root-cause", "preset-ui-audit"],
    },
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "crew-editor",
    initialEditorCrewId: "crew-release-check",
    initialCrewConfirmDelete: true,
  },
  play: async () => {
    const ui = within(document.body);
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("crewEditorDeleteConfirm") }));
    await ui.findByRole("button", { name: i18n.t("crewCustomMixButton") });
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("closePanel") }));
    await ui.findByText(i18n.t("executionMentionBrokenBanner"));
  },
};

export const CrewEditorNarrowPanel: Story = {
  globals: { viewport: { value: "panel" } },
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    initialTeamModalSubview: "crew-editor",
    initialEditorCrewId: "crew-with-missing",
  },
};

export const ConfirmedCrewDisplay: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: false,
    initialCrewMix: {
      baseCrewId: "crew-release-check",
      selectedPresetIds: ["preset-arch-review", "preset-ui-audit"],
    },
  },
};

export const ComposerMentionsAndUndo: Story = {
  args: {
    initialDraft: false,
    initialChipDoc: MENTIONS_SAMPLE_DOC,
  },
};

export const ComposerMentionsMenuOpen: Story = {
  args: {
    initialDraft: false,
    initialText: "请协助核对 @",
  },
};

export const BrokenRefsAndRepair: Story = {
  args: {
    initialDraft: false,
    initialChipDoc: BROKEN_MENTIONS_DOC,
  },
};

export const LoadingEmptyAndRetry: Story = {
  args: {
    initialDraft: false,
    initialTeamModalOpen: true,
    initialTeamModalTab: "crew",
    catalogStatus: "error",
    emptyData: true,
  },
};

export const LongTextAndNarrow: Story = {
  globals: { viewport: { value: "panel" } },
  args: {
    title: "Orders · 超长标题：多工作树下执行预设、临时混搭 Crew 与原成员续问窄视口验证",
    initialDraft: true,
    initialMainPresetId: "preset-long-name",
    initialText: "核对超长预设与窄屏布局",
  },
};

export const EmptyPicker: Story = {
  args: { emptyData: true, initialTeamModalOpen: true, initialTeamModalTab: "presets" },
};
