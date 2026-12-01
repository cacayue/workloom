import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, Cpu, Terminal } from "lucide-react";
import { normalizeModelSelection, type ModelSelection, type ProviderDriverKind, type ProviderOptionDescriptor, type ProviderOptionSelectionValue, type ServerProvider, type ServerProviderModel } from "@workloom/contracts";

type Translate = TFunction<"workbench">;
const reasoningLabels = { low: "effortLow", medium: "effortMedium", high: "effortHigh", xhigh: "effortXhigh", max: "effortMax" } as const;
const knownReasoningOptionIds = new Set(["reasoningEffort", "thought_level", "thinking"]);

interface ResolvedEndpoint {
  readonly driver: ProviderDriverKind | undefined;
  readonly providerLabel: string;
  readonly showInstanceName: boolean;
  readonly model: ServerProviderModel | undefined;
  readonly modelName: string;
  readonly reasoning: { id: string; value: ProviderOptionSelectionValue; label: string } | undefined;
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

function formatOptionValue(id: string, value: ProviderOptionSelectionValue, descriptor: ProviderOptionDescriptor | undefined, t: Translate) {
  if (typeof value === "boolean") return t(value ? "optionOn" : "optionOff");
  if (id === "reasoningEffort" && Object.hasOwn(reasoningLabels, value)) return t(reasoningLabels[value as keyof typeof reasoningLabels]);
  if (id === "serviceTier" && (value === "default" || value === "priority")) return t(value === "default" ? "optionDefault" : "priorityTier");
  return descriptor?.type === "select" ? descriptor.options.find(option => option.id === value)?.label ?? value : value;
}

function findReasoningDescriptor(model: ServerProviderModel | undefined) {
  return model?.capabilities?.optionDescriptors?.find(
    descriptor => descriptor.type === "select" && (descriptor.role === "reasoning" || descriptor.id === "reasoningEffort"),
  );
}

function resolveReasoning(selection: ModelSelection, model: ServerProviderModel | undefined, t: Translate) {
  const descriptor = findReasoningDescriptor(model);
  if (descriptor) {
    const normalized = normalizeModelSelection(selection, model);
    const value = normalized.options?.find(option => option.id === descriptor.id)?.value;
    return value === undefined ? undefined : { id: descriptor.id, value, label: formatOptionValue(descriptor.id, value, descriptor, t) };
  }
  // Catalog missing for a retired model: only trust explicitly recorded reasoning values.
  const recorded = selection.options?.find(option => knownReasoningOptionIds.has(option.id));
  return recorded && { ...recorded, label: formatOptionValue(recorded.id, recorded.value, undefined, t) };
}

function resolveEndpoint(providers: readonly ServerProvider[], selection: ModelSelection, t: Translate): ResolvedEndpoint {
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
    reasoning: resolveReasoning(selection, model, t),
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
  t: Translate,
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
    if (oldVal === nextVal || oldVal === undefined || nextVal === undefined) continue;
    const oldLabel = formatOptionValue(id, oldVal, fromDesc, t);
    const nextLabel = formatOptionValue(id, nextVal, toDesc, t);
    changes.push({
      id,
      label: id === "serviceTier" ? t("serviceTier") : toDesc?.label ?? fromDesc?.label ?? id,
      from: oldLabel === nextLabel ? `${oldLabel} (${oldVal})` : oldLabel,
      to: oldLabel === nextLabel ? `${nextLabel} (${nextVal})` : nextLabel,
    });
  }
  return changes;
}

function describeSelectionTransition(
  providers: readonly ServerProvider[],
  before: ModelSelection | undefined,
  after: ModelSelection | undefined,
  t: Translate,
): SelectionTransition | null {
  if (!before || !after) return null;
  const from = resolveEndpoint(providers, before, t);
  const to = resolveEndpoint(providers, after, t);
  const oldReason = from.reasoning, nextReason = to.reasoning;
  const reasoningChanged = oldReason !== undefined && nextReason !== undefined &&
    (oldReason.id !== nextReason.id || oldReason.value !== nextReason.value);
  if (reasoningChanged && oldReason.label === nextReason.label) {
    oldReason.label += ` (${oldReason.id === nextReason.id ? oldReason.value : oldReason.id})`;
    nextReason.label += ` (${oldReason.id === nextReason.id ? nextReason.value : nextReason.id})`;
  }
  if (before.instanceId !== after.instanceId) {
    return { kind: "instance-switch", from, to, showReasoning: reasoningChanged };
  }
  const modelChanged = before.model !== after.model;
  const otherChanges = collectOtherOptionChanges(from.model, to.model, before, after, t);
  if (!modelChanged && !reasoningChanged && otherChanges.length === 0) return null;

  let primaryLabel: string;
  let extraChanges: readonly OptionDiff[];
  if (modelChanged && reasoningChanged) {
    primaryLabel = `${from.modelName} ${oldReason.label} → ${to.modelName} ${nextReason.label}`;
    extraChanges = otherChanges;
  } else if (modelChanged) {
    primaryLabel = `${from.modelName} → ${to.modelName}`;
    extraChanges = otherChanges;
  } else if (reasoningChanged) {
    primaryLabel = t("changedOption", { label: t("reasoningEffort"), from: oldReason.label, to: nextReason.label });
    extraChanges = otherChanges;
  } else {
    const first = otherChanges[0]!;
    primaryLabel = t("changedOption", { ...first });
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
      {showReasoning && endpoint.reasoning && <span className="text-secondary">{endpoint.reasoning.label}</span>}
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
  const { t } = useTranslation("workbench");
  const transition = describeSelectionTransition(providers, before, after, t);
  if (!transition) return null;
  if (transition.kind === "instance-switch") {
    return (
      <HairlineDivider>
        <span>{t("instanceSwitch")}</span>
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
          <span>{t("extraChanges", { count: transition.extraChanges.length })}</span>
          <ChevronRight className="size-3 shrink-0 group-data-[panel-open]:rotate-90" aria-hidden="true" />
        </Collapsible.Trigger>
      </HairlineDivider>
      <Collapsible.Panel className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
        {transition.extraChanges.map(item => (
          <span key={item.id}>{t("changedOption", { ...item })}</span>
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
  const { t } = useTranslation("workbench");
  if (!from || !to || from.instanceId === to.instanceId) return null;
  const target = resolveEndpoint(providers, to, t);
  return (
    <output className="mx-auto mb-1.5 block max-w-[760px]">
      <HairlineDivider>
        <span>{t("nextInstance")}</span>
        <EndpointLabel endpoint={target} showReasoning={false} />
      </HairlineDivider>
    </output>
  );
}
