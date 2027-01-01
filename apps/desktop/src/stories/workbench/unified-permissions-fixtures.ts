import {
  CODEX_REASONING_OPTION_ID,
  agentPresetSchema,
  agentPresetSummarySchema,
  delegationMemberSummarySchema,
  delegationResultViewSchema,
  delegationSummarySchema,
  projectsContract,
  providersContract,
  targetResolutionResultSchema,
  threadsContract,
  type AgentPreset,
  type AgentPresetSummary,
  type DelegationMemberSummary,
  type DelegationResultView,
  type DelegationSummary,
  type MemberFollowUpPolicy,
  type Project,
  type RuntimeMode,
  type ServerProvider,
  type TargetResolutionResult,
  type ThreadSnapshotWithHistory,
  type WorktreeSlotView,
} from "@workloom/contracts";
import type { ComposerFileCandidate, ComposerSkillCandidate } from "@/features/thread/composer-trigger";
import type { MemberView } from "@/features/thread/delegation-member";
import { provider as baseProvider } from "./story-data";

const NOW = "2027-01-01T09:30:00Z";
const EARLIER = "2027-01-01T09:29:42Z";

export const PERMISSION_PROJECTS: readonly Project[] = projectsContract.list["~orpc"].outputSchema!.parse([
  { id: "orders", name: "Orders", status: "active", workspaceRoot: "/workspace/orders", repositoryIdentity: "/workspace/orders/.git" },
  { id: "long-project", name: "多工作树统一权限核验与文档发布工作区", status: "active", workspaceRoot: "/workspace/unified-permissions-review", repositoryIdentity: "/workspace/unified-permissions-review/.git" },
]);

export const PERMISSION_SLOTS: readonly WorktreeSlotView[] = projectsContract.listWorktreeSlots["~orpc"].outputSchema!.parse([
  {
    id: "slot-main",
    projectId: "orders",
    checkoutPath: "/workspace/orders",
    readonly: false,
    git: { branch: "main", head: "bed38f9e51234", locked: false, prunable: false },
  },
  {
    id: "slot-readonly",
    projectId: "orders",
    checkoutPath: "/workspace/orders-review-ro",
    readonly: true,
    git: { branch: "review/unified-permissions", head: "bed38f9e51234", locked: false, prunable: false },
  },
]);

export const PERMISSION_PROVIDERS: readonly ServerProvider[] = providersContract.list["~orpc"].outputSchema!.parse({
  providers: [
  {
    ...baseProvider,
    instanceId: "codex-main",
    driver: "codex",
    displayName: "Codex",
    enabled: true,
    installed: true,
    status: "ready",
    availability: "available",
    supportsSteer: true,
    canEnforceReadOnly: true,
    supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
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
    ],
  },
  {
    ...baseProvider,
    instanceId: "pi-local",
    driver: "pi",
    displayName: "Pi Local",
    enabled: true,
    installed: true,
    status: "ready",
    availability: "available",
    supportsSteer: false,
    canEnforceReadOnly: true,
    supportedRuntimeModes: ["read-only", "approval-required", "full-access"],
    models: [
      { slug: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", isCustom: false, isDefault: true, capabilities: {} },
    ],
  },
  {
    ...baseProvider,
    instanceId: "antigravity-main",
    driver: "antigravity",
    displayName: "Antigravity",
    enabled: true,
    installed: true,
    status: "ready",
    availability: "available",
    supportsSteer: false,
    canEnforceReadOnly: false,
    supportedRuntimeModes: ["approval-required", "full-access"],
    models: [
      { slug: "gemini-3-pro", name: "Gemini 3 Pro", isCustom: false, isDefault: true, capabilities: {} },
    ],
  },
  {
    ...baseProvider,
    instanceId: "codex-offline",
    driver: "codex",
    displayName: "Codex Offline",
    enabled: false,
    installed: false,
    status: "error",
    availability: "unavailable",
    unavailableReason: "offline",
    supportsSteer: false,
    canEnforceReadOnly: true,
    supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
    auth: { status: "unauthenticated" },
    models: [
      { slug: "gpt-5.4", name: "GPT-5.4", isCustom: false, isDefault: true, capabilities: {} },
    ],
  },
],
}).providers;

export const PERMISSION_SKILLS: readonly ComposerSkillCandidate[] = [
  { name: "workloom-ui-design", description: "在 Storybook 中制作可签字同构 Story", scope: "project", path: ".agents/skills/workloom-ui-design/SKILL.md" },
  { name: "code-review", description: "只读审校变更风险与边界", scope: "user", path: "~/.agents/skills/code-review/SKILL.md" },
];

export const PERMISSION_FILES: readonly ComposerFileCandidate[] = [
  { path: "docs/plans/2027-01-01-permissions/PLAN.md", directory: "docs/plans/2027-01-01-permissions" },
  { path: "apps/desktop/src/features/thread/permission-toolbar.tsx", directory: "apps/desktop/src/features/thread" },
];

export const PERMISSION_PRESETS: readonly AgentPreset[] = [
  agentPresetSchema.parse({
    id: "preset-frontend",
    name: "前端专家",
    description: "默认跟随父级；同一角色兼顾开发与普通评审，无需复制或免审批开关。",
    selection: { instanceId: "antigravity-main", model: "gemini-3-pro" },
    skills: [{ name: "workloom-ui-design", scope: "project", path: ".agents/skills/workloom-ui-design/SKILL.md" }],
    prompt: "开发按当前授权执行；普通评审仅给意见与反例，不改文件。",
    refs: ["docs/plans/2027-01-01-permissions/PLAN.md"],
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-arch-review",
    name: "架构审校",
    description: "固定只读上限，仅输出契约差异与最小反例。",
    selection: { instanceId: "codex-main", model: "gpt-5.4", options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }] },
    runtimeMode: "read-only",
    skills: [{ name: "code-review", scope: "user", path: "~/.agents/skills/code-review/SKILL.md" }],
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-builder",
    name: "自动构建",
    description: "固定使用 Codex 自动档；切换到 Pi 或 Antigravity 时保留草稿并提示改选。",
    selection: { instanceId: "codex-main", model: "gpt-5.4", options: [{ id: CODEX_REASONING_OPTION_ID, value: "medium" }] },
    runtimeMode: "auto",
    projectId: "orders",
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-legacy-unknown",
    name: "旧迁移预设 · 未知驱动",
    description: "升级时无法从原实例确认驱动，已保留内容并阻断执行与直接复制。",
    selection: { instanceId: "legacy-removed", model: "legacy-model" },
    runtimeModeReselectionRequired: true,
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
  agentPresetSchema.parse({
    id: "preset-long-name",
    name: "超长名称专家：统一运行权限、旧部分审批迁移、窄屏菜单边界与中英文排版核验",
    description: "用于验证超长角色名称与描述在编辑预设、权限菜单和列表卡片中的换行与截断表现。",
    selection: { instanceId: "codex-main", model: "gpt-5.4", options: [{ id: CODEX_REASONING_OPTION_ID, value: "high" }] },
    runtimeMode: "approval-required",
    projectId: null,
    createdAt: EARLIER,
    updatedAt: NOW,
  }),
];

export function buildPermissionPresetSummaries(
  presets: readonly AgentPreset[],
  providers: readonly ServerProvider[],
): readonly AgentPresetSummary[] {
  return presets.map(preset => {
    const provider = providers.find(item => item.instanceId === preset.selection.instanceId);
    const available = !preset.runtimeModeReselectionRequired
      && !!provider
      && provider.status === "ready"
      && provider.availability !== "unavailable"
      && provider.models.some(model => model.slug === preset.selection.model);
    const unavailableReason = preset.runtimeModeReselectionRequired
      ? "需重新选择受支持的实例、模型和固定权限"
      : !provider
        ? "实例不存在"
        : provider.availability === "unavailable"
          ? "实例离线"
          : undefined;
    return agentPresetSummarySchema.parse({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      projectId: preset.projectId ?? null,
      available,
      ...(unavailableReason && {
        unavailableReason,
        repairPath: {
          kind: "open_settings_presets" as const,
          presetId: preset.id,
          reason: preset.runtimeModeReselectionRequired
            ? "需重新选择受支持的实例、模型和固定权限"
            : unavailableReason,
        },
      }),
    });
  });
}

export type MemberScenarioKey =
  | "follow-parent-demo"
  | "full-access-unsupported"
  | "parent-readonly"
  | "preset-fixed"
  | "running-steer"
  | "missing-parent"
  | "legacy-converted";

export interface MemberScenarioBundle {
  readonly key: MemberScenarioKey;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly task: DelegationSummary;
  readonly member: DelegationMemberSummary;
  readonly followUpPolicy: MemberFollowUpPolicy;
  readonly view: MemberView;
  readonly result: DelegationResultView;
}

function makeSnapshot(input: {
  threadId: string;
  title: string;
  instanceId: string;
  model: string;
  runtimeMode: RuntimeMode;
  maxRuntimeMode?: RuntimeMode | undefined;
  continuationRuntimeMode?: "approval-required" | undefined;
  continuationBlocked?: true | undefined;
  running?: boolean | undefined;
  prompt: string;
  answer: string;
  queueItems?: readonly { id: string; prompt: string; runtimeMode: RuntimeMode }[] | undefined;
}): ThreadSnapshotWithHistory {
  const runId = `run-${input.threadId}`;
  const attemptId = `att-${input.threadId}`;
  const turnId = `turn-${input.threadId}`;
  const sessionId = `session-${input.threadId}`;
  const binding = { instanceId: input.instanceId, providerThreadId: sessionId };
  const raw = {
    thread: {
      id: input.threadId,
      projectId: "orders",
      worktreeId: null,
      parentThreadId: "thread-main",
      title: input.title,
      queueState: "active" as const,
      queuePauseReason: null,
      settledAt: null,
      createdAt: EARLIER,
      updatedAt: NOW,
      latestProvider: input.instanceId,
      activeRun: input.running ? { runId, status: "running" as const } : null,
      canFollowUp: true,
    },
    throughSeq: 4,
    bindings: [binding],
    runs: [
      {
        inputId: `input-${input.threadId}`,
        id: runId,
        threadId: input.threadId,
        createdAt: EARLIER,
        ...(input.running
          ? { status: "running" as const, startedAt: EARLIER }
          : { status: "succeeded" as const, startedAt: EARLIER, finishedAt: NOW, result: null }),
        firstContext: {
          projectId: "orders",
          worktreeId: null,
          checkout: { root: "/workspace/orders", branch: "main", head: "bed38f9e5" },
          selection: { instanceId: input.instanceId, model: input.model },
          policy: {
            cwd: "/workspace/orders",
            runtimeMode: input.runtimeMode,
            interactionMode: "default" as const,
            ...(input.maxRuntimeMode && { maxRuntimeMode: input.maxRuntimeMode }),
          },
        },
        ...(input.continuationRuntimeMode && { continuationRuntimeMode: input.continuationRuntimeMode }),
        ...(input.continuationBlocked && { continuationBlocked: input.continuationBlocked }),
      },
    ],
    attempts: [
      {
        id: attemptId,
        runId,
        instanceId: input.instanceId,
        providerThreadId: sessionId,
        dispatchedAt: EARLIER,
        dispatch: { kind: "possiblyDelivered" as const, loss: null },
        native: { kind: "identified" as const, turnId, startedAt: EARLIER },
      },
    ],
    pendingRequests: [],
    inputs: (input.queueItems ?? []).map((item, idx) => ({
      id: item.id,
      threadId: input.threadId,
      prompt: item.prompt,
      sourceKind: "user" as const,
      deliveryMode: "queue" as const,
      status: "queued" as const,
      position: idx,
      targetRunId: null,
      createdAt: NOW,
      updatedAt: NOW,
      lastPreflightError: null,
      continuation: null,
      attachments: [],
      selection: { instanceId: input.instanceId, model: input.model },
      policy: { runtimeMode: item.runtimeMode, interactionMode: "default" as const },
    })),
    history: [
      {
        binding,
        status: "available" as const,
        value: {
          threadId: sessionId,
          providerThreadId: sessionId,
          capturedAt: NOW,
          title: input.title,
          latestTurn: { providerTurnId: turnId, status: input.running ? "running" as const : "completed" as const },
          messages: [
            { messageId: `m-u-${input.threadId}`, providerTurnId: turnId, attemptId, role: "user" as const, text: input.prompt },
            { messageId: `m-a-${input.threadId}`, providerTurnId: turnId, attemptId, role: "assistant" as const, text: input.answer },
          ],
          toolCalls: [],
          pendingRequests: [],
        },
      },
    ],
  };
  return threadsContract.snapshot["~orpc"].outputSchema!.parse(raw);
}

export function createMemberScenarios(): readonly MemberScenarioBundle[] {
  const specs: Array<{
    key: MemberScenarioKey;
    labelZh: string;
    labelEn: string;
    threadId: string;
    handle: string;
    title: string;
    role: string;
    instanceId: string;
    model: string;
    status: "running" | "completed";
    runtimeMode: RuntimeMode;
    maxRuntimeMode?: RuntimeMode;
    continuationRuntimeMode?: "approval-required";
    continuationBlocked?: true;
    followUpPolicy: MemberFollowUpPolicy;
    canFollowUp: boolean;
    reasonCode?: "target_unavailable";
    prompt: string;
    answer: string;
    queueItems?: readonly { id: string; prompt: string; runtimeMode: RuntimeMode }[];
  }> = [
    {
      key: "follow-parent-demo",
      labelZh: "父完全访问 · 上次逐次",
      labelEn: "Parent full · Last ask",
      threadId: "member-follow-demo",
      handle: "m-fe-follow",
      title: "前端专家",
      role: "前端专家",
      instanceId: "codex-main",
      model: "gpt-5.4",
      status: "completed",
      // Intentionally set last Run mode AND maxRuntimeMode to approval-required to prove neither overrides the bound parent Run.
      runtimeMode: "approval-required",
      maxRuntimeMode: "approval-required",
      followUpPolicy: {
        status: "ready",
        selection: { instanceId: "codex-main", model: "gpt-5.4" },
        effectiveRuntimeMode: "full-access",
        ceilingRuntimeMode: "full-access",
        supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
        allowedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
        sources: [
          { kind: "parent", runId: "run-parent", runtimeMode: "full-access" },
          { kind: "preset" },
          { kind: "previous_run", runtimeMode: "approval-required" },
        ],
      },
      canFollowUp: true,
      prompt: "上次作为普通评审执行，临时收窄为「需要时询问」。",
      answer: "已返回评审意见。本次追问默认跟随绑定父 Run（完全访问），不会沿用上次临时档位或其 maxRuntimeMode。",
    },
    {
      key: "full-access-unsupported",
      labelZh: "父完全访问 · 实例不支持",
      labelEn: "Parent full · Unsupported",
      threadId: "member-full-unsupported",
      handle: "m-no-full",
      title: "前端专家 · 不支持完全访问",
      role: "前端专家",
      instanceId: "codex-main",
      model: "gpt-5.4",
      status: "completed",
      runtimeMode: "approval-required",
      // Simulate Host response: parent Run is full-access, instance cannot run full-access -> Host refuses to auto-downgrade!
      followUpPolicy: {
        status: "blocked",
        ceilingRuntimeMode: "full-access",
        supportedRuntimeModes: ["read-only", "approval-required"],
        allowedRuntimeModes: ["read-only", "approval-required"],
        blockedReason: "mode_not_supported",
        sources: [
          { kind: "parent", runId: "run-parent", runtimeMode: "full-access" },
          { kind: "preset" },
          { kind: "previous_run", runtimeMode: "approval-required" },
        ],
      },
      canFollowUp: true,
      prompt: "绑定父 Run 为完全访问，但当前实例仅支持「只读 / 需要时询问」。",
      answer: "Host 拒绝静默降档；请打开权限菜单手动收窄至「只读」或「需要时询问」恢复发送。",
    },
    {
      key: "parent-readonly",
      labelZh: "父级只读",
      labelEn: "Parent read-only",
      threadId: "member-parent-ro",
      handle: "m-parent-ro",
      title: "前端专家 · 只读父级",
      role: "前端专家",
      instanceId: "codex-main",
      model: "gpt-5.4",
      status: "completed",
      runtimeMode: "read-only",
      followUpPolicy: {
        status: "ready",
        selection: { instanceId: "codex-main", model: "gpt-5.4" },
        effectiveRuntimeMode: "read-only",
        ceilingRuntimeMode: "read-only",
        supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
        allowedRuntimeModes: ["read-only"],
        sources: [
          { kind: "parent", runId: "run-parent", runtimeMode: "read-only" },
          { kind: "preset" },
          { kind: "previous_run", runtimeMode: "read-only" },
        ],
      },
      canFollowUp: true,
      prompt: "父级 Run 当前为只读，预设跟随父级。",
      answer: "受绑定父 Run 只读限制，所有可写档位已禁用。",
    },
    {
      key: "preset-fixed",
      labelZh: "预设固定上限",
      labelEn: "Fixed preset cap",
      threadId: "member-preset-cap",
      handle: "m-preset-cap",
      title: "审校专家 · 固定上限",
      role: "架构审校",
      instanceId: "codex-main",
      model: "gpt-5.4",
      status: "completed",
      runtimeMode: "approval-required",
      followUpPolicy: {
        status: "ready",
        selection: { instanceId: "codex-main", model: "gpt-5.4" },
        effectiveRuntimeMode: "approval-required",
        ceilingRuntimeMode: "approval-required",
        supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
        allowedRuntimeModes: ["read-only", "approval-required"],
        sources: [
          { kind: "parent", runId: "run-parent", runtimeMode: "full-access" },
          { kind: "preset", runtimeMode: "approval-required" },
          { kind: "previous_run", runtimeMode: "approval-required" },
        ],
      },
      canFollowUp: true,
      prompt: "父级为完全访问，但当前预设固定上限为「需要时询问」。",
      answer: "追问默认跟随并受预设上限收窄至「需要时询问」，不可放宽。",
    },
    {
      key: "running-steer",
      labelZh: "运行中插话",
      labelEn: "Running steer",
      threadId: "member-running",
      handle: "m-codex-s",
      title: "样式排版审校",
      role: "前端专家",
      instanceId: "codex-main",
      model: "gpt-5.4",
      status: "running",
      runtimeMode: "auto",
      maxRuntimeMode: "full-access",
      followUpPolicy: {
        status: "ready",
        selection: { instanceId: "codex-main", model: "gpt-5.4" },
        effectiveRuntimeMode: "full-access",
        ceilingRuntimeMode: "full-access",
        supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
        allowedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
        sources: [
          { kind: "parent", runId: "run-parent", runtimeMode: "full-access" },
          { kind: "preset" },
          { kind: "previous_run", runtimeMode: "auto" },
        ],
      },
      canFollowUp: true,
      prompt: "梳理宽窄屏下的权限盾牌对齐方式与焦点轮廓。",
      answer: "正在核对 1440px 与 390px 下的触发按钮换行与菜单边界…",
    },
    {
      key: "missing-parent",
      labelZh: "无父级证据",
      labelEn: "Missing parent",
      threadId: "member-missing-parent",
      handle: "m-no-parent",
      title: "旧成员 · 缺父级证据",
      role: "前端专家",
      instanceId: "codex-main",
      model: "gpt-5.4",
      status: "completed",
      runtimeMode: "approval-required",
      followUpPolicy: {
        status: "blocked",
        supportedRuntimeModes: [],
        allowedRuntimeModes: [],
        blockedReason: "parent_policy_missing",
        sources: [],
      },
      canFollowUp: true,
      prompt: "历史 Run 记录了 approval-required，但无法读到绑定父 Run 权限。",
      answer: "历史结果可读；因缺少父级证据，已阻断发送新追问，不按上次运行猜测。",
    },
    {
      key: "legacy-converted",
      labelZh: "旧部分审批迁移",
      labelEn: "Legacy scoped",
      threadId: "member-legacy-ag",
      handle: "m-ag-legacy",
      title: "前端专家 · 旧记录",
      role: "前端专家",
      instanceId: "antigravity-main",
      model: "gemini-3-pro",
      status: "completed",
      runtimeMode: "full-access",
      continuationRuntimeMode: "approval-required",
      followUpPolicy: {
        status: "ready",
        selection: { instanceId: "antigravity-main", model: "gemini-3-pro" },
        effectiveRuntimeMode: "approval-required",
        ceilingRuntimeMode: "approval-required",
        supportedRuntimeModes: ["approval-required", "full-access"],
        allowedRuntimeModes: ["approval-required"],
        sources: [
          { kind: "parent", runId: "run-parent", runtimeMode: "full-access" },
          { kind: "legacy_continuation", runtimeMode: "approval-required" },
          { kind: "previous_run", runtimeMode: "full-access" },
        ],
      },
      canFollowUp: true,
      prompt: "旧部分审批样本：历史 firstContext 保留 full-access，续跑档位已转为 approval-required。",
      answer: "历史快照保留原 full-access；迁移续跑已按规则收窄为「需要时询问」。",
    },
  ];

  return specs.map(spec => {
    const target = { instanceId: spec.instanceId, model: spec.model };
    const task = delegationSummarySchema.parse({
      id: `del-${spec.threadId}`,
      parentThreadId: "thread-main",
      parentRunId: "run-parent",
      role: spec.role,
      title: spec.title,
      taskSummary: spec.prompt,
      handle: spec.handle,
      childThreadId: spec.threadId,
      boundRunId: `run-${spec.threadId}`,
      boundAttemptId: `att-${spec.threadId}`,
      runtimeMode: spec.continuationRuntimeMode ?? spec.runtimeMode,
      canFollowUp: spec.canFollowUp,
      requestedTarget: target,
      actualTarget: target,
      status: spec.status,
      blockedReason: spec.continuationBlocked ? "continuation_blocked" : null,
      resultReady: spec.status === "completed",
      consumptionState: spec.status === "completed" ? "consumed" : null,
      errorCode: null,
      errorMessage: null,
      createdAt: EARLIER,
      updatedAt: NOW,
      settledAt: spec.status === "completed" ? NOW : null,
      readAt: spec.status === "completed" ? NOW : null,
      consumedAt: spec.status === "completed" ? NOW : null,
      elapsedMs: 4200,
    });
    const member = delegationMemberSummarySchema.parse({
      ...task,
      displayName: spec.title,
      latestHandle: spec.handle,
      latestDelegationId: task.id,
      latestStatus: task.status,
      taskCount: 1,
      latestTaskAt: NOW,
      reuse: spec.canFollowUp
        ? { canFollowUp: true }
        : { canFollowUp: false, reasonCode: spec.reasonCode ?? "target_unavailable" },
      tasks: [{ ...task, delegationId: task.id, followUpInputId: null }],
    });
    const snapshot = makeSnapshot({
      threadId: spec.threadId,
      title: spec.title,
      instanceId: spec.instanceId,
      model: spec.model,
      runtimeMode: spec.runtimeMode,
      maxRuntimeMode: spec.maxRuntimeMode,
      continuationRuntimeMode: spec.continuationRuntimeMode,
      continuationBlocked: spec.continuationBlocked,
      running: spec.status === "running",
      prompt: spec.prompt,
      answer: spec.answer,
      queueItems: spec.queueItems,
    });
    const result = delegationResultViewSchema.parse({
      delegationId: task.id,
      handle: spec.handle,
      status: spec.status,
      resultReady: spec.status === "completed",
      refs: [],
      body: spec.answer,
    });
    return {
      key: spec.key,
      labelZh: spec.labelZh,
      labelEn: spec.labelEn,
      task,
      member,
      followUpPolicy: spec.followUpPolicy,
      view: { status: "ready", snapshot, live: null },
      result,
    };
  });
}

export type CapabilityProfileKey = "full-5" | "no-write-auto" | "no-readonly-enforce" | "readonly-only";

export const CAPABILITY_PROFILES: ReadonlyArray<{
  readonly key: CapabilityProfileKey;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly supportedRuntimeModes: readonly RuntimeMode[];
  readonly canEnforceReadOnly: boolean;
}> = [
  {
    key: "full-5",
    labelZh: "5 档完整",
    labelEn: "All 5 modes",
    supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
    canEnforceReadOnly: true,
  },
  {
    key: "no-write-auto",
    labelZh: "收窄为 2 档",
    labelEn: "Narrowed (2)",
    supportedRuntimeModes: ["approval-required", "full-access"],
    canEnforceReadOnly: false,
  },
  {
    key: "no-readonly-enforce",
    labelZh: "禁强制只读",
    labelEn: "No RO enforce",
    supportedRuntimeModes: ["read-only", "approval-required", "auto-accept-edits", "auto", "full-access"],
    canEnforceReadOnly: false,
  },
  {
    key: "readonly-only",
    labelZh: "仅只读",
    labelEn: "Read-only only",
    supportedRuntimeModes: ["read-only"],
    canEnforceReadOnly: true,
  },
];

export function withProviderCapabilityProfile(
  providers: readonly ServerProvider[],
  instanceId: string,
  profileKey: CapabilityProfileKey,
): readonly ServerProvider[] {
  const profile = CAPABILITY_PROFILES.find(item => item.key === profileKey);
  if (!profile) return providers;
  return providersContract.list["~orpc"].outputSchema!.parse({
    providers: providers.map(provider =>
      provider.instanceId === instanceId
        ? {
            ...provider,
            supportedRuntimeModes: [...profile.supportedRuntimeModes],
            canEnforceReadOnly: profile.canEnforceReadOnly,
          }
        : provider,
    ),
  }).providers;
}

export function validatePlannedResolution(input: {
  instanceId: string;
  model: string;
  cwd: string;
  runtimeMode: RuntimeMode;
  ceilingMode?: RuntimeMode | undefined;
}): TargetResolutionResult {
  return targetResolutionResultSchema.parse({
    status: "ready",
    cwd: input.cwd,
    resolvedSelection: { instanceId: input.instanceId, model: input.model },
    resolvedPolicy: {
      cwd: input.cwd,
      runtimeMode: input.runtimeMode,
      interactionMode: "default",
      ...(input.ceilingMode && { maxRuntimeMode: input.ceilingMode }),
    },
    skills: [],
    refs: [],
    issues: [],
    canAgentReselect: false,
  });
}
