import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, Cpu, Terminal } from "lucide-react";
import { normalizeModelSelection, type ModelSelection, type ProviderDriverKind, type ProviderOptionDescriptor, type ProviderOptionSelectionValue, type ServerProvider, type ServerProviderModel } from "@workloom/contracts";

const optionLabels = new Map(Object.entries({ reasoningEffort: "推理强度", serviceTier: "服务档位" }));
const valueLabels = new Map(Object.entries({ low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高", default: "默认", priority: "优先", true: "开", false: "关" }));
const knownReasoningOptionIds = new Set(["reasoningEffort", "thought_level", "thinking"]);

interface ResolvedEndpoint {
  readonly driver: ProviderDriverKind | undefined;
  readonly providerLabel: string;
  readonly showInstanceName: boolean;
  readonly model: ServerProviderModel | undefined;
  readonly modelName: string;
  readonly reasoning: string | undefined;
}

interface OptionDiff {
  readonly id: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

type SelectionTransition =
  | {
    readonly kind: "instance-switch";
    readonly from: ResolvedEndpoint;
    readonly to: ResolvedEndpoint;
    readonly showReasoning: boolean;
  }
  | {
    readonly kind: "config-change";
    readonly primaryLabel: string;
    readonly extraChanges: readonly OptionDiff[];
  };

function formatOptionValue(value: ProviderOptionSelectionValue | undefined, descriptor?: ProviderOptionDescriptor) {
  if (value === undefined) return undefined;
  const mapped = valueLabels.get(String(value).toLowerCase());
  if (mapped) return mapped;
  if (descriptor?.type === "select") {
    return descriptor.options.find(option => option.id === value)?.label ?? String(value);
  }
  return String(value);
}

function findReasoningDescriptor(model: ServerProviderModel | undefined) {
  return model?.capabilities?.optionDescriptors?.find(
    descriptor => descriptor.type === "select" && (descriptor.role === "reasoning" || descriptor.id === "reasoningEffort"),
  );
}

function resolveReasoning(selection: ModelSelection, model: ServerProviderModel | undefined) {
  const descriptor = findReasoningDescriptor(model);
  if (descriptor) {
    const normalized = normalizeModelSelection(selection, model);
    const value = normalized.options?.find(option => option.id === descriptor.id)?.value;
    return formatOptionValue(value, descriptor);
  }
  // Catalog missing for a retired model: only trust explicitly recorded reasoning values.
  const recorded = selection.options?.find(option => knownReasoningOptionIds.has(option.id));
  return formatOptionValue(recorded?.value);
}

function resolveEndpoint(providers: readonly ServerProvider[], selection: ModelSelection): ResolvedEndpoint {
  const provider = providers.find(item => item.instanceId === selection.instanceId);
  const model = provider?.models.find(item => item.slug === selection.model);
  const driver = provider?.driver;
  const sameDriverCount = driver ? providers.filter(item => item.driver === driver).length : 0;
  return {
    driver,
    providerLabel: provider?.displayName ?? selection.instanceId,
    showInstanceName: sameDriverCount > 1,
    model,
    modelName: model?.shortName ?? model?.name ?? selection.model,
    reasoning: resolveReasoning(selection, model),
  };
}

function isReasoningOption(id: string, fromDesc?: ProviderOptionDescriptor, toDesc?: ProviderOptionDescriptor) {
  if (knownReasoningOptionIds.has(id)) return true;
  return (fromDesc?.type === "select" && fromDesc.role === "reasoning")
    || (toDesc?.type === "select" && toDesc.role === "reasoning");
}

function collectOtherOptionChanges(
  fromModel: ServerProviderModel | undefined,
  toModel: ServerProviderModel | undefined,
  before: ModelSelection,
  after: ModelSelection,
): OptionDiff[] {
  const fromNorm = normalizeModelSelection(before, fromModel);
  const toNorm = normalizeModelSelection(after, toModel);
  const ids = new Set([
    ...(before.options ?? []),
    ...(after.options ?? []),
    ...(fromNorm.options ?? []),
    ...(toNorm.options ?? []),
  ].map(option => option.id));
  const changes: OptionDiff[] = [];
  for (const id of ids) {
    const fromDesc = fromModel?.capabilities?.optionDescriptors?.find(descriptor => descriptor.id === id);
    const toDesc = toModel?.capabilities?.optionDescriptors?.find(descriptor => descriptor.id === id);
    if (isReasoningOption(id, fromDesc, toDesc)) continue;
    const oldVal = (fromDesc ? fromNorm : before).options?.find(option => option.id === id)?.value;
    const nextVal = (toDesc ? toNorm : after).options?.find(option => option.id === id)?.value;
    const oldLabel = formatOptionValue(oldVal, fromDesc);
    const nextLabel = formatOptionValue(nextVal, toDesc);
    if (oldVal === nextVal || !oldLabel || !nextLabel || oldLabel === nextLabel) continue;
    changes.push({
      id,
      label: optionLabels.get(id) ?? toDesc?.label ?? fromDesc?.label ?? id,
      from: oldLabel,
      to: nextLabel,
    });
  }
  return changes;
}

function describeSelectionTransition(
  providers: readonly ServerProvider[],
  before: ModelSelection | undefined,
  after: ModelSelection | undefined,
): SelectionTransition | null {
  if (!before || !after) return null;
  const from = resolveEndpoint(providers, before);
  const to = resolveEndpoint(providers, after);
  const reasoningChanged = from.reasoning !== undefined && to.reasoning !== undefined && from.reasoning !== to.reasoning;
  if (before.instanceId !== after.instanceId) {
    return { kind: "instance-switch", from, to, showReasoning: reasoningChanged };
  }
  const modelChanged = before.model !== after.model;
  const otherChanges = collectOtherOptionChanges(from.model, to.model, before, after);
  if (!modelChanged && !reasoningChanged && otherChanges.length === 0) return null;

  let primaryLabel: string;
  let extraChanges: readonly OptionDiff[];
  if (modelChanged && reasoningChanged) {
    primaryLabel = `${from.modelName} ${from.reasoning} → ${to.modelName} ${to.reasoning}`;
    extraChanges = otherChanges;
  } else if (modelChanged) {
    primaryLabel = `${from.modelName} → ${to.modelName}`;
    extraChanges = otherChanges;
  } else if (reasoningChanged) {
    primaryLabel = `推理强度：${from.reasoning} → ${to.reasoning}`;
    extraChanges = otherChanges;
  } else {
    const first = otherChanges[0]!;
    primaryLabel = `${first.label}：${first.from} → ${first.to}`;
    extraChanges = otherChanges.slice(1);
  }
  return { kind: "config-change", primaryLabel, extraChanges };
}

function DriverIcon({ driver }: { driver: ProviderDriverKind | undefined }) {
  if (driver === "codex") return <Terminal className="size-3.5 shrink-0 text-muted" aria-hidden="true" />;
  if (driver) return <Cpu className="size-3.5 shrink-0 text-muted" aria-hidden="true" />;
  return null;
}

function EndpointLabel({ endpoint, showReasoning }: { endpoint: ResolvedEndpoint; showReasoning: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1 text-primary">
      <DriverIcon driver={endpoint.driver} />
      {(!endpoint.driver || endpoint.showInstanceName) && (
        <span className="text-secondary">{endpoint.providerLabel}</span>
      )}
      <span>{endpoint.modelName}</span>
      {showReasoning && endpoint.reasoning && <span className="text-secondary">{endpoint.reasoning}</span>}
    </span>
  );
}

function HairlineDivider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-0.5 text-xs text-secondary">
      <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
      <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-center">
        {children}
      </div>
      <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
    </div>
  );
}

export function SelectionDivider({ providers, before, after }: {
  providers: readonly ServerProvider[];
  before: ModelSelection | undefined;
  after: ModelSelection | undefined;
}) {
  const transition = describeSelectionTransition(providers, before, after);
  if (!transition) return null;
  if (transition.kind === "instance-switch") {
    return (
      <HairlineDivider>
        <span>实例切换</span>
        <EndpointLabel endpoint={transition.from} showReasoning={transition.showReasoning} />
        <span aria-hidden="true">→</span>
        <EndpointLabel endpoint={transition.to} showReasoning={transition.showReasoning} />
      </HairlineDivider>
    );
  }
  if (!transition.extraChanges.length) {
    return <HairlineDivider><span>{transition.primaryLabel}</span></HairlineDivider>;
  }
  return (
    <Collapsible.Root>
      <HairlineDivider>
        <span>{transition.primaryLabel}</span>
        <Collapsible.Trigger className="group inline-flex min-h-6 items-center gap-0.5 rounded-sm px-1 text-muted hover:text-primary">
          <span>+{transition.extraChanges.length} 项</span>
          <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
        </Collapsible.Trigger>
      </HairlineDivider>
      <Collapsible.Panel className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
        {transition.extraChanges.map(item => (
          <span key={item.id}>{item.label}：{item.from} → {item.to}</span>
        ))}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

export function PendingInstanceSwitchDivider({ providers, from, to }: {
  providers: readonly ServerProvider[];
  from: ModelSelection | undefined;
  to: ModelSelection | undefined;
}) {
  if (!from || !to || from.instanceId === to.instanceId) return null;
  const target = resolveEndpoint(providers, to);
  return (
    <output className="mx-auto mb-1.5 block max-w-[760px]">
      <HairlineDivider>
        <span>下次使用</span>
        <EndpointLabel endpoint={target} showReasoning={false} />
      </HairlineDivider>
    </output>
  );
}
