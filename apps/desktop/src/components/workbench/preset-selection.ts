import { isReasoningOptionId, type ModelSelection, type PresetSkillRef, type RuntimeMode, type ServerProvider } from "@workloom/contracts";
import type { useTranslation } from "react-i18next";
import { findReasoningDescriptor } from "@/features/thread/composer-options";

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
    const baseEffort = optionEffort(baseline, providers) ?? t("optionDefault");
    const curEffort = optionEffort(current, providers) ?? t("optionDefault");
    if (baseEffort !== curEffort) {
      parts.push(t("presetOverrideEffort", { from: baseEffort, to: curEffort }));
    }
  }
  if (baselineMode !== currentMode) {
    parts.push(t("presetOverrideMode", { from: baselineMode, to: currentMode }));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
