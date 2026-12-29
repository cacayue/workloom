import { isReasoningOptionId, type ModelSelection, type PresetSkillRef, type RuntimeMode, type ServerProvider } from "@workloom/contracts";
import type { useTranslation } from "react-i18next";
import { findReasoningDescriptor, formatOptionLabel, formatOptionValue, readyModels, resolveOptions } from "@/features/thread/composer-options";
import { inputPermissionLabel } from "@/features/thread/permission-copy";

function selectionModel(selection: ModelSelection, providers: readonly ServerProvider[]) {
  const provider = providers.find(item => item.instanceId === selection.instanceId);
  return provider && readyModels(provider).find(item => item.slug === selection.model);
}

export function normalizeSelectionForCompare(selection: ModelSelection, providers: readonly ServerProvider[]) {
  return resolveOptions(selection, selectionModel(selection, providers));
}

export function optionEffort(selection: ModelSelection, providers: readonly ServerProvider[]) {
  const provider = providers.find(item => item.instanceId === selection.instanceId);
  const descriptor = findReasoningDescriptor(provider?.models.find(model => model.slug === selection.model));
  const value = selection.options?.find(({ id }) => descriptor ? descriptor.id === id : isReasoningOptionId(id))?.value;
  return typeof value === "string" ? value : undefined;
}

export function presetSkillRef(skill: PresetSkillRef, cwd: string): PresetSkillRef {
  const { name, scope, path } = skill;
  const root = cwd.replaceAll("\\", "/").replace(/\/$/, "") + "/";
  const normalized = path?.replaceAll("\\", "/");
  const relative = scope === "project" && cwd && normalized?.startsWith(root)
    ? normalized.slice(root.length) : path;
  return { name, ...(scope && { scope }), ...(relative && { path: relative }) };
}

export function sameSkill(a: PresetSkillRef, b: PresetSkillRef) {
  return a.name === b.name && a.scope === b.scope && a.path === b.path;
}

export function describeSelectionOverride(
  baseline: ModelSelection | undefined,
  current: ModelSelection | undefined,
  baselineMode: RuntimeMode,
  currentMode: RuntimeMode,
  providers: readonly ServerProvider[],
  t: ReturnType<typeof useTranslation<"workbench">>["t"],
): string | null {
  if (!baseline || !current) return null;
  const parts: string[] = [];
  if (baseline.model !== current.model || baseline.instanceId !== current.instanceId) {
    const fromLabel = baseline.instanceId !== current.instanceId ? `${baseline.instanceId}/${baseline.model}` : baseline.model;
    const toLabel = baseline.instanceId !== current.instanceId ? `${current.instanceId}/${current.model}` : current.model;
    parts.push(t("presetOverrideModel", { from: fromLabel, to: toLabel }));
  } else {
    const model = selectionModel(baseline, providers);
    const before = resolveOptions(baseline, model).options ?? [];
    const after = resolveOptions(current, model).options ?? [];
    for (const id of new Set([...before, ...after].map(option => option.id))) {
      const from = before.find(option => option.id === id)?.value;
      const to = after.find(option => option.id === id)?.value;
      if (from === to) continue;
      const descriptor = model?.capabilities?.optionDescriptors?.find(option => option.id === id);
      parts.push(t("presetOverrideOption", {
        label: descriptor ? formatOptionLabel(descriptor, t) : id,
        from: from === undefined ? t("optionDefault") : formatOptionValue(id, from, descriptor, t),
        to: to === undefined ? t("optionDefault") : formatOptionValue(id, to, descriptor, t),
      }));
    }
  }
  if (baselineMode !== currentMode) {
    parts.push(t("presetOverrideMode", { from: t(inputPermissionLabel(baselineMode)), to: t(inputPermissionLabel(currentMode)) }));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
