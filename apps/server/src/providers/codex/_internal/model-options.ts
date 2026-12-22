import { CODEX_REASONING_OPTION_ID, type ModelSelection, type ProviderOptionDescriptor, type ServerProviderModel } from "@workloom/contracts";
import { selectionReasoningEffort } from "@workloom/provider-core";
import type { V2ModelListResponse__Model } from "../_generated/schema.gen.ts";

type ProbeModel = V2ModelListResponse__Model;

function reasoningOption(model: ProbeModel): ProviderOptionDescriptor | undefined {
    const efforts = model.supportedReasoningEfforts ?? [];
    const defaultEffort = model.defaultReasoningEffort;
    if (!efforts.length) return;
    return {
        id: CODEX_REASONING_OPTION_ID,
        label: "Reasoning",
        type: "select",
        role: "reasoning",
        options: efforts.map(({ reasoningEffort, description }) => ({
            id: reasoningEffort,
            label: reasoningEffort === "xhigh"
                ? "Extra High"
                : reasoningEffort.charAt(0).toUpperCase() + reasoningEffort.slice(1),
            description,
            ...(reasoningEffort === defaultEffort ? { isDefault: true } : {}),
        })),
        ...(defaultEffort ? { currentValue: defaultEffort } : {}),
    };
}

function serviceTierOption(model: ProbeModel): ProviderOptionDescriptor | undefined {
    const tiers = model.serviceTiers?.length ? model.serviceTiers.map(tier => ({ id: tier.id, label: tier.name }))
        : (model.additionalSpeedTiers ?? []).map(id => ({ id, label: id }));
    if (tiers.length === 1 && tiers[0]?.id === "fast") {
        return { type: "boolean", id: "fast", label: "Fast", currentValue: model.defaultServiceTier === "fast" };
    } else if (tiers.length) {
        const allTiers = tiers.some(tier => tier.id === "default")
            ? tiers
            : [{ id: "default", label: "Standard" }, ...tiers];
        const defaultTier = model.defaultServiceTier && allTiers.some(tier => tier.id === model.defaultServiceTier)
            ? model.defaultServiceTier
            : "default";
        return {
            type: "select",
            id: "serviceTier",
            label: "Service tier",
            options: allTiers.map(tier => ({
                ...tier,
                ...(tier.id === defaultTier ? { isDefault: true } : {}),
            })),
            currentValue: defaultTier,
        };
    }
}

export function mapCodexModel(model: ProbeModel): ServerProviderModel {
    const optionDescriptors = [reasoningOption(model), serviceTierOption(model)].filter(option => option !== undefined);
    return {
        slug: model.model,
        name: model.displayName?.trim() || model.model,
        isCustom: false,
        ...(model.isDefault ? { isDefault: true } : {}),
        capabilities: optionDescriptors.length ? { optionDescriptors } : null,
    };
}

export function codexTurnOptions(selection: ModelSelection) {
    const effort = selectionReasoningEffort(selection);
    const tier = selection.options?.find(option => option.id === "serviceTier")?.value;
    const fast = selection.options?.find(option => option.id === "fast")?.value;
    return {
        ...(typeof tier === "string"
            ? { serviceTier: tier === "default" ? null : tier }
            : typeof fast === "boolean" ? { serviceTier: fast ? "fast" : null } : {}),
        ...(effort === undefined ? {} : { effort }),
    };
}
