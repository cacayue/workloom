import type { JSONContent } from "@tiptap/core";
import {
  CODEX_REASONING_OPTION_ID,
  agentPresetSchema,
  agentPresetSummarySchema,
  crewDetailSchema,
  crewSchema,
  crewSummarySchema,
  delegationMemberSummarySchema,
  delegationResultViewSchema,
  delegationSummarySchema,
  delegationTargetSchema,
  presetCatalogResponseSchema,
  presetsContract,
  projectsContract,
  targetResolutionResultSchema,
  threadLiveStreamEventSchema,
  threadsContract,
  type AgentPreset,
  type AgentPresetSummary,
  type Crew,
  type CrewDetail,
  type CrewSummary,
  type DelegationMemberSummary,
  type DelegationResultView,
  type DelegationSummary,
  type Project,
  type SaveAgentPresetBody,
  type SaveCrewBody,
  type ServerProvider,
  type TargetResolutionInput,
  type TargetResolutionResult,
  type ThreadSnapshotWithHistory,
} from "@workloom/contracts";
import type { ComposerAgentCandidate, ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import type { MemberView } from "@/features/thread/delegation-member";
import { provider as baseProvider } from "@/stories/workbench/story-data";
import type { PresetWorkbenchEvent } from "@/stories/workbench/presets-conversation-stream";

const NOW = "2026-12-16T08:00:00Z";
const EARLIER = "2026-12-15T10:00:00Z";

const projectsOutputSchema = projectsContract.list["~orpc"].outputSchema!;

export const STORY_PROJECTS: readonly Project[] = projectsOutputSchema.parse([
  { id: "orders", name: "Orders", status: "active", workspaceRoot: "/workspace/orders", repositoryIdentity: "/workspace/orders/.git" },
  { id: "other-project", name: "Billing", status: "active", workspaceRoot: "/workspace/billing", repositoryIdentity: null },
]);

export const STORY_PROVIDERS: readonly ServerProvider[] = [
  {
    ...baseProvider,
    instanceId: "codex-main",
    driver: "codex",
    displayName: "Codex",
    supportsSteer: true,
    models: [
      {
        slug: "gpt-5.4",
        name: "GPT-5.4",
        isCustom: false,
        isDefault: true,
        capabilities: {
          optionDescriptors: [
            {
              type: "select",
              role: "reasoning",
              id: CODEX_REASONING_OPTION_ID,
              label: "推理强度",
              options: [
                { id: "low", label: "低" },
                { id: "medium", label: "中", isDefault: true },
                { id: "high", label: "高" },
              ],
            },
          ],
        },
      },
      {
        slug: "gpt-5.3-codex",
        name: "GPT-5.3 Codex",
        isCustom: false,
        isDefault: false,
        capabilities: {
          optionDescriptors: [
            {
              type: "select",
              role: "reasoning",
              id: CODEX_REASONING_OPTION_ID,
              label: "推理强度",
              options: [
                { id: "medium", label: "中", isDefault: true },
                { id: "high", label: "高" },
              ],
            },
          ],
        },
      },
    ],
  },
  {
    ...baseProvider,
    instanceId: "pi-local",
    driver: "pi",
    displayName: "Pi Local",
    supportsSteer: false,
    models: [
      { slug: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", isCustom: false, isDefault: true, capabilities: {} },
    ],
  },
  {
    ...baseProvider,
    instanceId: "codex-offline",
    driver: "codex",
    displayName: "Codex Offline",
    status: "error",
    auth: { status: "unauthenticated" },
    models: [
      { slug: "gpt-5.4", name: "GPT-5.4", isCustom: false, isDefault: true, capabilities: {} },
    ],
  },
];

export const STORY_SKILLS: readonly ComposerSkillCandidate[] = [
  { name: "to-spec", description: "收敛需求与验收边界", scope: "project", path: ".agents/skills/to-spec/SKILL.md" },
  { name: "code-review", description: "按风险与变更面核对代码", scope: "user", path: "~/.agents/skills/code-review/SKILL.md" },
  { name: "workloom-ui-design", description: "生成可人工签字的同构 UI Story", scope: "project", path: ".agents/skills/workloom-ui-design/SKILL.md" },
];

export const STORY_FILES: readonly ComposerFileCandidate[] = [
  { path: "src/export/filename.ts", directory: "src/export" },
  { path: "src/export/timezone.ts", directory: "src/export" },
  { path: "docs/architecture/09-delegation.md", directory: "docs/architecture" },
];

export const STORY_AGENTS: readonly ComposerAgentCandidate[] = [
  {
    id: "codex-main:gpt-5.4",
    driver: "codex",
    instanceLabel: "Codex",
    modelLabel: "gpt-5.4",
    optionLabel: "high",
    selection: delegationTargetSchema.parse({
      instanceId: "codex-main",
      model: "gpt-5.4",
      options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }],
    }),
    availability: "ready",
  },
  {
    id: "pi-local:claude-sonnet-4-5",
    driver: "pi",
    instanceLabel: "Pi Local",
    modelLabel: "claude-sonnet-4-5",
    selection: delegationTargetSchema.parse({ instanceId: "pi-local", model: "claude-sonnet-4-5" }),
    availability: "ready",
  },
  {
    id: "codex-offline:gpt-5.4",
    driver: "codex",
    instanceLabel: "Codex Offline",
    modelLabel: "gpt-5.4",
    selection: delegationTargetSchema.parse({ instanceId: "codex-offline", model: "gpt-5.4" }),
    availability: "unavailable",
    unavailableReason: "provider_unready",
  },
];

export const INITIAL_PRESETS: readonly AgentPreset[] = [
  agentPresetSchema.parse({
    id: "preset-arch-review",
    name: "架构审校",
    description: "核对契约边界、状态机与架构文档一致性",
    selection: { instanceId: "codex-main", model: "gpt-5.4", options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }] },
    skills: [{ name: "to-spec", scope: "project", path: ".agents/skills/to-spec/SKILL.md" }],
    prompt: "只报告基于源码与契约的缺口与反例，不做静默改动。",
    refs: ["docs/architecture/09-delegation.md"],
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-root-cause",
    name: "根因排查",
    description: "只读定位日志、竞态与测试故障根因",
    selection: { instanceId: "pi-local", model: "claude-sonnet-4-5" },
    skills: [{ name: "code-review", scope: "user", path: "~/.agents/skills/code-review/SKILL.md" }],
    prompt: "给出最小反例、精确文件位置与修复建议。",
    refs: ["src/export/filename.ts"],
    projectId: "orders",
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-ui-audit",
    name: "界面核验",
    description: "对照双主题、窄视口与交互可达性核查界面",
    selection: { instanceId: "codex-main", model: "gpt-5.3-codex", options: [{ id: CODEX_REASONING_OPTION_ID, value: "medium" }] },
    skills: [{ name: "workloom-ui-design", scope: "project", path: ".agents/skills/workloom-ui-design/SKILL.md" }],
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-broken-skill",
    name: "隔离目录缺 Skill",
    description: "测试切换工作树后缺少指定 Skill 的诚实报错",
    selection: { instanceId: "codex-main", model: "gpt-5.4", options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }] },
    skills: [{ name: "missing-worktree-skill", scope: "project", path: ".agents/skills/missing/SKILL.md" }],
    refs: ["src/export/filename.ts"],
    projectId: "orders",
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-cross-project",
    name: "跨项目私有预设",
    description: "仅 Billing 项目可见的私有配置",
    selection: { instanceId: "codex-main", model: "gpt-5.4" },
    projectId: "other-project",
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-long-name",
    name: "超长名称预设：多工作树协同核对架构契约、双主题对比度与窄屏遮挡边界验证",
    description: "用于核对超长预设名称、超长职责描述与长模型标识在窄视口下的省略和换行表现",
    selection: { instanceId: "codex-main", model: "gpt-5.4", options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }] },
    skills: [{ name: "to-spec", scope: "project" }, { name: "code-review", scope: "user" }],
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
];

export const INITIAL_CREWS: readonly Crew[] = [
  crewSchema.parse({
    id: "crew-release-check",
    name: "发布检查",
    description: "架构审校 + 根因排查 + 界面核验的标准组合",
    presetIds: ["preset-arch-review", "preset-root-cause", "preset-ui-audit"],
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  crewSchema.parse({
    id: "crew-with-missing",
    name: "含失效预设组合",
    description: "保留已删预设 ID，不按同名自动补绑",
    presetIds: ["preset-arch-review", "preset-deleted-id"],
    projectId: "orders",
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
];

function buildPresetSummary(
  preset: AgentPreset,
  providers: readonly ServerProvider[],
  scopeProjectId: string | null = "orders",
): AgentPresetSummary {
  if (preset.projectId && scopeProjectId && preset.projectId !== scopeProjectId) {
    return agentPresetSummarySchema.parse({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      projectId: preset.projectId,
      available: false,
      unavailableReason: "preset_forbidden",
      repairPath: { kind: "open_settings_presets" as const, presetId: preset.id, reason: "预设不在当前项目可见范围" },
    });
  }
  const prov = providers.find(p => p.instanceId === preset.selection.instanceId);
  const available = !!prov && prov.status === "ready" && prov.models.some(m => m.slug === preset.selection.model);
  return agentPresetSummarySchema.parse({
    id: preset.id,
    name: preset.name,
    description: preset.description,
    projectId: preset.projectId ?? null,
    available,
    ...(!available && {
      unavailableReason: prov ? `实例 ${prov.displayName ?? prov.instanceId} 未就绪` : "实例不存在",
      repairPath: { kind: "open_settings_presets" as const, presetId: preset.id, reason: "目标实例或模型不可用" },
    }),
  });
}

function buildCrewSummaryAndDetail(
  crew: Crew,
  presets: readonly AgentPreset[],
  providers: readonly ServerProvider[],
): { summary: CrewSummary; detail: CrewDetail } {
  const invalidPresetIds: string[] = [];
  const members = crew.presetIds.map(presetId => {
    const found = presets.find(p => p.id === presetId);
    if (!found) {
      invalidPresetIds.push(presetId);
      return {
        presetId,
        status: "missing" as const,
        repairPath: { kind: "open_settings_presets" as const, crewId: crew.id, presetId, reason: `预设 ${presetId} 已删除` },
      };
    }
    return {
      presetId,
      status: "available" as const,
      preset: buildPresetSummary(found, providers),
    };
  });
  const summary = crewSummarySchema.parse({
    id: crew.id,
    name: crew.name,
    description: crew.description,
    projectId: crew.projectId ?? null,
    presetCount: crew.presetIds.length,
    ...(invalidPresetIds.length > 0 && {
      invalidPresetIds,
      repairPath: { kind: "open_settings_presets" as const, crewId: crew.id, reason: `包含 ${invalidPresetIds.length} 个已失效预设` },
    }),
  });
  const detail = crewDetailSchema.parse({
    ...crew,
    members,
    ...(invalidPresetIds.length > 0 && {
      repairPath: { kind: "open_settings_presets" as const, crewId: crew.id, reason: `包含 ${invalidPresetIds.length} 个已失效预设` },
    }),
  });
  return { summary, detail };
}

export function validateCatalogSnapshot(
  presets: readonly AgentPreset[],
  crews: readonly Crew[],
  providers: readonly ServerProvider[],
  scopeProjectId: string | null = "orders",
) {
  const presetSummaries = presets.map(p => buildPresetSummary(p, providers, scopeProjectId));
  const crewPairs = crews.map(c => buildCrewSummaryAndDetail(c, presets, providers));
  presetCatalogResponseSchema.parse({
    view: "catalog",
    presets: presetSummaries,
    crews: crewPairs.map(pair => pair.summary),
  });
  return {
    presetSummaries,
    crewSummaries: crewPairs.map(pair => pair.summary),
    crewDetails: Object.fromEntries(crewPairs.map(pair => [pair.detail.id, pair.detail])),
  };
}

export function validateSavePreset(body: SaveAgentPresetBody, existing: readonly AgentPreset[]): AgentPreset {
  const parsedBody = presetsContract.savePreset["~orpc"].inputSchema!.parse({ body }).body;
  const now = new Date().toISOString();
  const prev = parsedBody.id ? existing.find(p => p.id === parsedBody.id) : undefined;
  return presetsContract.savePreset["~orpc"].outputSchema!.parse({
    id: prev ? prev.id : `preset-${crypto.randomUUID().slice(0, 8)}`,
    name: parsedBody.name,
    description: parsedBody.description,
    selection: parsedBody.selection,
    ...(parsedBody.skills && { skills: parsedBody.skills }),
    ...(parsedBody.prompt !== undefined && { prompt: parsedBody.prompt }),
    ...(parsedBody.refs && { refs: parsedBody.refs }),
    projectId: parsedBody.projectId ?? null,
    createdAt: prev ? prev.createdAt : now,
    updatedAt: now,
  });
}

export function validateSaveCrew(body: SaveCrewBody, existing: readonly Crew[] = []): Crew {
  const parsedBody = presetsContract.saveCrew["~orpc"].inputSchema!.parse({ body }).body;
  const now = new Date().toISOString();
  const prev = parsedBody.id ? existing.find(c => c.id === parsedBody.id) : undefined;
  return presetsContract.saveCrew["~orpc"].outputSchema!.parse({
    id: prev ? prev.id : (parsedBody.id ?? `crew-${crypto.randomUUID().slice(0, 8)}`),
    name: parsedBody.name,
    description: parsedBody.description,
    presetIds: parsedBody.presetIds,
    projectId: parsedBody.projectId ?? null,
    createdAt: prev ? prev.createdAt : now,
    updatedAt: now,
  });
}

export function validateDeleteCrew(crewId: string): { crewId: string } {
  const parsedParams = presetsContract.deleteCrew["~orpc"].inputSchema!.parse({ params: { crewId } }).params;
  return presetsContract.deleteCrew["~orpc"].outputSchema!.parse({ crewId: parsedParams.crewId });
}

export function resolveStoryTarget(input: TargetResolutionInput, presets: readonly AgentPreset[], providers: readonly ServerProvider[], activeProjectId: string | null): TargetResolutionResult {
  const preset = input.preset ?? (input.presetId ? presets.find(p => p.id === input.presetId) : undefined);
  const fullPreset = input.presetId ? presets.find(p => p.id === input.presetId) : undefined;
  const issues: TargetResolutionResult["issues"][number][] = [];
  if (input.presetId && !preset) {
    issues.push({
      code: "preset_missing",
      item: input.presetId,
      cwd: input.targetCwd,
      message: `预设 ${input.presetId} 不存在或已删除`,
      repairAction: "请在预设配置中重新创建或改选其他预设",
      repairPath: { kind: "open_settings_presets", presetId: input.presetId, reason: "预设不存在" },
    });
  } else if (fullPreset?.projectId && fullPreset.projectId !== activeProjectId) {
    issues.push({
      code: "preset_forbidden",
      item: fullPreset.id,
      cwd: input.targetCwd,
      message: "所选预设仅限其他项目访问",
      repairAction: "改为全局预设或在当前项目新建预设",
      repairPath: { kind: "open_settings_presets", presetId: fullPreset.id, reason: "跨项目不可用" },
    });
  }
  const sel = input.explicit?.selection
    ? {
        instanceId: input.explicit.selection.instanceId ?? preset?.selection.instanceId ?? input.inherited.selection.instanceId,
        model: input.explicit.selection.model ?? preset?.selection.model ?? input.inherited.selection.model,
        options: input.explicit.selection.options ?? preset?.selection.options ?? input.inherited.selection.options,
      }
    : (preset?.selection ?? input.inherited.selection);
  const prov = providers.find(p => p.instanceId === sel.instanceId);
  if (!prov || prov.status !== "ready") {
    issues.push({
      code: "model_unavailable",
      item: `${sel.instanceId}/${sel.model}`,
      cwd: input.targetCwd,
      message: `目标实例 ${sel.instanceId} 当前不可用`,
      repairAction: "更换可用 Provider 实例或模型",
      ...(input.presetId && { repairPath: { kind: "open_settings_presets", presetId: input.presetId, reason: "目标实例不可用" } }),
    });
  }
  const skills = (preset?.skills ?? []).map(skill => {
    const exists = STORY_SKILLS.some(s => s.name === skill.name);
    if (!exists) {
      issues.push({
        code: "skill_missing",
        item: skill.name,
        cwd: input.targetCwd,
        message: `当前目录缺少 Skill $${skill.name}`,
        repairAction: "编辑预设移除缺失项或切回含该 Skill 的目录",
        ...(input.presetId && { repairPath: { kind: "open_settings_presets", presetId: input.presetId, reason: `缺少 Skill $${skill.name}` } }),
      });
    }
    return {
      name: skill.name,
      source: "preset" as const,
      status: exists ? ("available" as const) : ("missing" as const),
      cwd: input.targetCwd,
      ...(skill.scope && { scope: skill.scope }),
      ...(skill.path && { path: skill.path }),
      ...(!exists && { reason: "Not found in current worktree" }),
    };
  });
  return targetResolutionResultSchema.parse({
    status: issues.length > 0 ? "blocked" : "ready",
    cwd: input.targetCwd,
    resolvedSelection: sel,
    resolvedPolicy: {
      cwd: input.targetCwd,
      runtimeMode: input.explicit?.runtimeMode ?? input.inherited.runtimeMode,
      interactionMode: input.explicit?.interactionMode ?? input.inherited.interactionMode,
      maxRuntimeMode: input.inherited.maxRuntimeMode,
    },
    ...(preset && { presetSource: { presetId: preset.id, presetName: preset.name, presetUpdatedAt: preset.updatedAt } }),
    skills,
    refs: (preset?.refs ?? []).map(ref => ({ ref, source: "preset" as const, status: "readable" as const, cwd: input.targetCwd })),
    issues,
    canAgentReselect: input.callerKind === "autonomous",
  });
}

const snapshotSchema = threadsContract.snapshot["~orpc"].outputSchema!;

export function createStoryMemberData() {
  const targetCodex = STORY_AGENTS[0]!.selection;
  const targetPi = STORY_AGENTS[1]!.selection;
  const tasks: DelegationSummary[] = [
    delegationSummarySchema.parse({
      id: "task-filename",
      parentThreadId: "thread-main",
      parentRunId: "run-parent-1",
      title: "核对文件名扩展",
      handle: "m-filename",
      childThreadId: "child-filename",
      boundRunId: "run-filename",
      boundAttemptId: "att-filename",
      requestedTarget: targetCodex,
      actualTarget: targetCodex,
      status: "completed",
      canFollowUp: true,
      runtimeMode: "auto",
      blockedReason: null,
      resultReady: true,
      consumptionState: "consumed",
      errorCode: null,
      errorMessage: null,
      createdAt: EARLIER,
      updatedAt: NOW,
      settledAt: NOW,
      readAt: NOW,
      consumedAt: NOW,
      elapsedMs: 38_000,
    }),
    delegationSummarySchema.parse({
      id: "task-timezone",
      parentThreadId: "thread-main",
      parentRunId: "run-parent-1",
      title: "按门店时区核对",
      handle: "m-timezone",
      childThreadId: "child-timezone",
      boundRunId: "run-timezone",
      boundAttemptId: "att-timezone",
      requestedTarget: targetPi,
      actualTarget: targetPi,
      status: "running",
      canFollowUp: true,
      runtimeMode: "read-only",
      blockedReason: null,
      resultReady: false,
      consumptionState: null,
      errorCode: null,
      errorMessage: null,
      createdAt: NOW,
      updatedAt: NOW,
      settledAt: null,
      readAt: null,
      consumedAt: null,
      elapsedMs: 14_000,
    }),
    delegationSummarySchema.parse({
      id: "task-cancelled",
      parentThreadId: "thread-main",
      parentRunId: "run-parent-1",
      title: "旧导出性能排查",
      handle: "m-cancelled",
      childThreadId: "child-cancelled",
      boundRunId: "run-cancelled",
      boundAttemptId: "att-cancelled",
      requestedTarget: targetCodex,
      actualTarget: targetCodex,
      status: "cancelled",
      canFollowUp: false,
      runtimeMode: "read-only",
      blockedReason: null,
      resultReady: false,
      consumptionState: null,
      errorCode: null,
      errorMessage: null,
      createdAt: EARLIER,
      updatedAt: EARLIER,
      settledAt: EARLIER,
      readAt: null,
      consumedAt: null,
      elapsedMs: 11_000,
    }),
  ];

  const members: DelegationMemberSummary[] = tasks.map(task =>
    delegationMemberSummarySchema.parse({
      childThreadId: task.childThreadId,
      parentThreadId: task.parentThreadId,
      displayName: task.title ?? task.handle,
      latestHandle: task.handle,
      latestDelegationId: task.id,
      latestStatus: task.status,
      runtimeMode: task.runtimeMode,
      requestedTarget: task.requestedTarget,
      actualTarget: task.actualTarget,
      reuse: task.status === "cancelled"
        ? { canFollowUp: false, reasonCode: "cancelled", reasonMessage: "成员已取消，不可继续追问" }
        : { canFollowUp: true },
      taskCount: 1,
      latestTaskAt: task.createdAt,
      tasks: [{
        delegationId: task.id,
        handle: task.handle,
        parentRunId: task.parentRunId,
        followUpInputId: null,
        boundRunId: task.boundRunId,
        boundAttemptId: task.boundAttemptId,
        title: task.title,
        status: task.status,
        requestedTarget: task.requestedTarget,
        actualTarget: task.actualTarget,
        runtimeMode: task.runtimeMode,
        resultReady: task.resultReady,
        consumptionState: task.consumptionState,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        settledAt: task.settledAt,
      }],
    }),
  );

  const conversations: Record<string, MemberView> = {};
  for (const task of tasks) {
    const binding = { instanceId: task.requestedTarget.instanceId, providerThreadId: `prov-${task.id}` };
    const active = task.status === "running";
    const snapshot: ThreadSnapshotWithHistory = snapshotSchema.parse({
      thread: {
        id: task.childThreadId,
        projectId: "orders",
        parentThreadId: task.parentThreadId,
        worktreeId: "wt-1",
        title: task.title ?? task.handle,
        queueState: "active",
        queuePauseReason: null,
        settledAt: null,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        activeRun: active ? { runId: task.boundRunId, status: "running" } : null,
        latestProvider: binding.instanceId,
        canFollowUp: task.canFollowUp,
        runtimeMode: task.runtimeMode,
      },
      throughSeq: 3,
      pendingRequests: [],
      bindings: [binding],
      runs: [
        active
          ? {
              id: task.boundRunId,
              threadId: task.childThreadId,
              inputId: `input-${task.id}`,
              createdAt: task.createdAt,
              startedAt: task.createdAt,
              status: "running",
            }
          : task.status === "completed"
            ? {
                id: task.boundRunId,
                threadId: task.childThreadId,
                inputId: `input-${task.id}`,
                createdAt: task.createdAt,
                startedAt: task.createdAt,
                status: "succeeded",
                finishedAt: task.settledAt!,
                result: "已确认超长店名截断时保留 .csv 扩展名。",
              }
            : {
                id: task.boundRunId,
                threadId: task.childThreadId,
                inputId: `input-${task.id}`,
                createdAt: task.createdAt,
                startedAt: task.createdAt,
                status: "cancelled",
                finishedAt: task.settledAt!,
              },
      ],
      attempts: [{
        ...binding,
        id: task.boundAttemptId,
        runId: task.boundRunId,
        dispatchedAt: task.createdAt,
        dispatch: { kind: "possiblyDelivered", loss: null },
        native: active
          ? { kind: "identified", turnId: `turn-${task.id}`, startedAt: task.createdAt }
          : { kind: "terminal", turnId: `turn-${task.id}`, startedAt: task.createdAt, endedAt: task.settledAt, observedAt: task.updatedAt, outcome: task.status },
      }],
      history: [{
        binding,
        status: "available",
        value: {
          threadId: task.childThreadId,
          providerThreadId: binding.providerThreadId,
          capturedAt: task.updatedAt,
          title: task.title ?? task.handle,
          latestTurn: null,
          pendingRequests: [],
          toolCalls: [],
          messages: [
            { messageId: `u-${task.id}`, providerTurnId: `turn-${task.id}`, role: "user", text: `请执行任务：${task.title}` },
            ...(task.status === "completed"
              ? [{ messageId: `a-${task.id}`, providerTurnId: `turn-${task.id}`, role: "assistant" as const, text: "已核对扩展名保留边界。" }]
              : []),
          ],
        },
      }],
    });
    const liveEvent = threadLiveStreamEventSchema.parse({
      type: "live.snapshot",
      snapshot: active ? {
        runId: task.boundRunId,
        threadId: task.childThreadId,
        attemptId: task.boundAttemptId,
        providerId: binding.instanceId,
        startedAt: task.createdAt,
        phase: "responding",
        pendingRequests: [],
        toolCalls: [],
        streamingMessages: [],
      } : null,
    });
    if (liveEvent.type !== "live.snapshot") throw new Error("Expected live.snapshot");
    conversations[task.childThreadId] = { status: "ready", snapshot, live: liveEvent.snapshot };
  }

  const results: Record<string, DelegationResultView> = {
    "task-filename": delegationResultViewSchema.parse({
      delegationId: "task-filename",
      handle: "m-filename",
      runtimeMode: "auto",
      canFollowUp: true,
      resultReady: true,
      status: "completed",
      body: "已确认超长店名截断时保留 .csv 扩展名。",
      refs: ["src/export/filename.ts:41"],
    }),
  };

  const events: PresetWorkbenchEvent[] = [
    { kind: "message", message: { role: "user", text: "请核对导出文件名与门店时区边界。", messageId: "msg-1", threadId: "thread-main", instance: "codex-main" } },
    { kind: "message", message: { role: "assistant", text: "已完成文件名扩展核对，时区任务仍在执行中；你可以继续通过 @ 引用预设、组合或原成员。", messageId: "msg-2", threadId: "thread-main", instance: "codex-main" } },
  ];

  return { tasks, members, conversations, results, events };
}

export const MENTIONS_SAMPLE_DOC: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "composerChip", attrs: { kind: "preset", label: "架构审校", value: "preset-arch-review", meta: "gpt-5.4", status: "active" } },
        { type: "text", text: " " },
        { type: "composerChip", attrs: { kind: "crew", label: "发布检查", value: "crew-release-check", status: "active" } },
        { type: "text", text: " " },
        { type: "composerChip", attrs: { kind: "child_thread", label: "核对文件名扩展", value: "child-filename", meta: "空闲", status: "active" } },
        { type: "text", text: " 请先对照边界条件再给结论" },
      ],
    },
  ],
};

export const CREW_MENTION_DRAFT_DOC: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "composerChip", attrs: { kind: "crew", label: "发布检查", value: "crew-release-check", status: "active" } },
        { type: "text", text: " 请按发布清单复核本次改动" },
      ],
    },
  ],
};

export const BROKEN_MENTIONS_DOC: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "composerChip", attrs: { kind: "preset", label: "已删审校预设", value: "preset-deleted-id", status: "missing", reason: "预设已删除" } },
        { type: "text", text: " " },
        { type: "composerChip", attrs: { kind: "crew", label: "含失效预设组合", value: "crew-with-missing", status: "unavailable", reason: "含 1 项失效引用" } },
        { type: "text", text: " " },
        { type: "composerChip", attrs: { kind: "child_thread", label: "旧导出性能排查", value: "child-cancelled", status: "unavailable", reason: "成员已取消，不可继续追问" } },
        { type: "text", text: " 请继续检查导出脚本" },
      ],
    },
  ],
};
