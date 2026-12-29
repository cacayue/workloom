import { useContext, useState, useRef, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  CODEX_REASONING_OPTION_ID,
  type ModelSelection,
  type RuntimeMode,
} from "@workloom/contracts";
import { UnifiedComposer } from "@/features/thread/composer";
import { LegacyComposerMode } from "@/features/thread/inline-reference-chip";
import {
  AttachmentTray,
  type TrayItem,
} from "@/features/thread/attachment-tray";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import { appendExecutionMentionChips } from "@/features/thread/composer-ergonomics";
import { defaultSlashCommands } from "@/features/thread/composer-trigger";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import { ExecutionTeamDialog } from "./execution-team-dialog";
import {
  INITIAL_CREWS,
  INITIAL_PRESETS,
  STORY_PROVIDERS,
  STORY_PROJECTS,
  STORY_SKILLS,
  STORY_AGENTS,
  validateCatalogSnapshot,
  validateSaveCrew,
  validateSavePreset,
} from "./execution-presets-fixtures";
import type { ReviewMember } from "./review-member";

const projects = [
  {
    ...STORY_PROJECTS[0]!,
    name: "MyAgent",
    workspaceRoot: "/workspace/MyAgent",
    repositoryIdentity: "/workspace/MyAgent/.git",
  },
  STORY_PROJECTS[1]!,
];
const providers = STORY_PROVIDERS.filter((p) => p.enabled).map((p, i) =>
  i
    ? p
    : {
        ...p,
        models: [
          { ...p.models[0]!, slug: "gpt-6.3-astra", name: "GPT-6.3-Astra" },
          ...p.models.map((m) => ({ ...m, isDefault: false })),
        ],
      },
);
const skills = [
  ...["build", "plan", "verify"].map((name) => ({
    name,
    scope: "project" as const,
    description: {
      build: "执行开发任务",
      plan: "整理实施计划",
      verify: "独立验真",
    }[name]!,
    path: ".agents/skills/" + name + "/SKILL.md",
  })),
  ...STORY_SKILLS,
];
const modes: RuntimeMode[] = [
  "read-only",
  "approval-required",
  "auto",
  "full-access",
];
type Draft = { text: string; doc?: TiptapComposerProps["chipDoc"] };
export function DeskInput({
  id,
  active,
  editing,
  running,
  paused,
  waiting,
  files,
  members,
  history,
  submit,
  stop,
  resume,
  cancel,
}: {
  id: number;
  active: boolean;
  editing: string | undefined;
  running: boolean;
  paused: boolean;
  waiting: boolean;
  files: string[];
  members: ReviewMember[];
  history: string[];
  submit: (text: string, steer: boolean) => void;
  stop: () => void;
  resume: () => void;
  cancel: () => void;
}) {
  const { t } = useTranslation("workbench");
  const legacyComposer = useContext(LegacyComposerMode);
  const [base, write] = useState<Draft>({ text: "" }),
    [revision, revise] = useState<Draft>();
  const draft = editing !== undefined ? (revision ?? { text: editing }) : base;
  const setDraft = editing !== undefined ? revise : write;
  const [picker, toggle] = useState(false),
    [team, showTeam] = useState(false);
  const [selection, select] = useState<ModelSelection>({
    instanceId: "codex-main",
    model: "gpt-6.3-astra",
    options: [{ id: CODEX_REASONING_OPTION_ID, value: "low" }],
  });
  const [permission, allow] = useState<RuntimeMode>(
      id === 2 ? "approval-required" : "full-access",
    ),
    [pref, prefer] = useState<"queue" | "steer">("queue");
  const [projectId, bind] = useState<string | null>(projects[0]!.id),
    [branch, checkout] = useState("milestone/m1.10"),
    [isolate, baseBranch] = useState<string | null>(null);
  const project = projects.find((p) => p.id === projectId);
  const [query, filter] = useState("");
  const paths = files.map((path) => ({ path }));
  const matches = paths.filter((f) =>
    f.path.toLowerCase().includes(query.toLowerCase()),
  );
  const [presets, setPresets] = useState(INITIAL_PRESETS.slice(0, 3)),
    [crews, setCrews] = useState(INITIAL_CREWS.slice(0, 1));
  const catalog = useMemo(
    () => validateCatalogSnapshot(presets, crews, providers, projectId),
    [presets, crews, projectId],
  );
  const [mix, setMix] = useState<CrewMixSelection>({
    baseCrewId: null,
    selectedPresetIds: [],
  });
  const [main, setMain] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const [filesInDraft, add] = useState<TrayItem[]>([]),
    [drag, dragging] = useState(false);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const list = urls.current;
    return () => list.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  function attach(input: readonly File[]) {
    const items = input.map((file): TrayItem => {
      const key = crypto.randomUUID();
      if (file.type.startsWith("image/")) {
        const src = URL.createObjectURL(file);
        urls.current.add(src);
        return {
          id: key,
          status: "ready",
          item: { kind: "image", src, name: file.name },
        };
      }
      return {
        id: key,
        status: "ready",
        item: { kind: "file", name: file.name, sizeBytes: file.size },
      };
    });
    add((prev) => [...prev, ...items]);
  }
  const editingQueue = editing !== undefined;
  const attachments = editingQueue ? [] : filesInDraft;
  const canSteer =
    running &&
    !!providers.find((p) => p.instanceId === selection.instanceId)
      ?.supportsSteer;
  const hasText = !!draft.text.trim() || !!attachments.length;
  const mode = editingQueue
    ? hasText
      ? "edit_save"
      : "blocked"
    : !hasText
      ? running
        ? "stop"
        : paused
          ? "resume"
          : "blocked"
      : running && canSteer && pref === "steer"
        ? "steer"
        : running || waiting || paused
          ? "queue"
          : "send";
  function send(invert: boolean, text: string) {
    if (mode === "blocked" || (!text.trim() && !attachments.length)) return;
    submit(
      [
        text.trim(),
        ...attachments.map((a) =>
          a.status === "ready" ? a.item.name : a.name,
        ),
      ]
        .filter(Boolean)
        .join("\n"),
      canSteer && (pref === "steer") !== invert,
    );
    if (editingQueue) revise(undefined);
    else {
      write({ text: "" });
      add([]);
    }
  }
  if (!editingQueue && revision) revise(undefined);
  return (
    <div
      className="min-w-0"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          dragging(true);
        }
      }}
      onDragLeave={() => dragging(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          dragging(false);
          if (!editingQueue) attach([...e.dataTransfer.files]);
        }
      }}
    >
      <input
        hidden
        type="file"
        multiple
        ref={chooser}
        onChange={(e) => {
          attach(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <UnifiedComposer
        key={editingQueue ? "edit" : "draft"}
        editor={{
          inputId: active ? "message-input" : "inactive-" + id,
          value: draft.text,
          initialText: draft.text,
          chipDoc: draft.doc,
          projectName: project?.name,
          placeholder: t(project ? "projectPrompt" : "generalPrompt"),
          onChange: (text, doc) => setDraft({ text, doc }),
          onSubmit: ({ prompt }, invert) => send(invert, prompt),
          onEscape: () => {
            if (editingQueue) cancel();
          },
          historyKey: "integrated-" + id,
          promptHistory: history,
          fileState: !project
            ? { status: "unbound" }
            : matches.length
              ? { status: "ready", items: matches }
              : { status: "empty" },
          onQueryFiles: filter,
          commands: defaultSlashCommands(t),
          skills,
          agents: STORY_AGENTS,
          onSlashCommand: (c) => {
            if (c.id === "model") toggle(true);
            else setDraft({ text: "" });
          },
          memberMentions: members.map((m) => ({
            kind: "child_thread",
            name: m.title,
            id: m.childThreadId,
            statusLabel: m.running ? "运行中" : "已完成",
            status: "ready",
          })),
          presetMentions: catalog.presetSummaries.map((p) => ({
            kind: "preset",
            name: p.name,
            id: p.id,
            description: p.description ?? "",
            status: p.available ? "ready" : "unavailable",
          })),
          crewMentions: catalog.crewSummaries.map((c) => ({
            kind: "crew",
            name: c.name,
            id: c.id,
            description: c.description ?? "",
            presetCount: c.presetCount,
            status: "ready",
          })),
          ...(!editingQueue && {
            onAddAttachment: () => chooser.current?.click(),
            onPasteFiles: attach,
            onLongTextPaste: (text: string) => {
              attach([
                new File([text], "粘贴文本.txt", { type: "text/plain" }),
              ]);
              return true;
            },
          }),
          attachmentTray: (attachments.length > 0 || drag) && (
            <AttachmentTray
              items={attachments}
              dragging={drag}
              onRemove={(key) => add(filesInDraft.filter((f) => f.id !== key))}
              onRetry={() => chooser.current?.click()}
            />
          ),
        }}
        team={{
          open: team,
          onOpen: () => showTeam(true),
          active: !!main,
          badgeCount: mix.selectedPresetIds.length,
          buttonId: "team-" + id,
        }}
        picker={{
          providers,
          selection,
          open: picker,
          setOpen: toggle,
          onChange: select,
          disabled: !active,
          loading: false,
          capabilities: {
            preference: pref,
            changePreference: prefer,
            restore: (v) => v,
          },
        }}
        primary={{ mode, canSteer, onAction: mode === "stop" ? stop : mode === "resume" ? resume : undefined }}
        context={{
          projects,
          project,
          projectsRead: true,
          selectedProjectId: projectId,
          slots: [],
          selectedSlotId: null,
          slotsLoading: false,
          sending: false,
          contextDisabled: false,
          onProject: bind,
          onSlot: () => baseBranch(null),
          branchControl: {
            locked: id !== 4,
            projectGit: {
              isGit: !!project?.repositoryIdentity,
              branch,
              head: null,
              dirty: false,
            },
            branches: [...new Set([branch, "milestone/m1.10", "dev"])].map(
              (name) => ({
                name,
                isCurrent: name === branch,
                occupiedSlotId: null,
              }),
            ),
            isolateInWorktree: !!isolate,
            isolateBaseBranch: isolate,
            onSetIsolate: (value, base) =>
              baseBranch(value ? (base ?? branch) : null),
            onSelectBranch: checkout,
            onCreateBranch: checkout,
          },
          mode: permission,
          allowed: modes,
          supported: modes,
          onMode: allow,
        }}
      />
      {team && (
        <ExecutionTeamDialog
          open
          onOpenChange={showTeam}
          initialTab={id === 4 ? "presets" : "crew"}
          presets={presets}
          presetSummaries={catalog.presetSummaries}
          crews={catalog.crewSummaries}
          crewDetails={catalog.crewDetails}
          providers={providers}
          projects={projects}
          activeProjectId={projectId}
          activeMainPresetId={main}
          currentSelection={selection}
          availableSkills={skills}
          availableFiles={paths}
          crewMix={mix}
          onCrewMixChange={setMix}
          onSavePreset={async (body) => {
            const next = validateSavePreset(body, presets);
            setPresets([...presets.filter((p) => p.id !== next.id), next]);
            return next;
          }}
          onDeletePreset={async (key) =>
            setPresets(presets.filter((p) => p.id !== key))
          }
          onSaveCrew={async (body) => {
            const next = validateSaveCrew(body, crews);
            setCrews([...crews.filter((c) => c.id !== next.id), next]);
            return next;
          }}
          onDeleteCrew={async (key) =>
            setCrews(crews.filter((c) => c.id !== key))
          }
          onApplyToMainThread={
            id === 4
              ? (key) => {
                  setMain(key);
                  const preset = presets.find((p) => p.id === key);
                  if (preset) select(preset.selection);
                }
              : undefined
          }
          onApplyToMessage={(payload) => {
            const selected =
              payload.kind === "crew" ? [payload.crew] : payload.presets;
            setDraft(
              appendExecutionMentionChips(
                draft.doc,
                draft.text,
                selected.map((p) => ({
                  kind: payload.kind === "crew" ? "crew" : "preset",
                  value: p.id,
                  label: p.name,
                  status: "active",
                })),
                { trailingSpace: legacyComposer },
              ),
            );
            showTeam(false);
          }}
        />
      )}
    </div>
  );
}
