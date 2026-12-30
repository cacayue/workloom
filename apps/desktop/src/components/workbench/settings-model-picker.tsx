import { instanceLabel } from "@/lib/provider-label";
import { SettingsRow, type SettingsEnvLock } from "@/components/ui/settings-primitives";
import type { ReactNode } from "react";
import {
  isReasoningOptionId,
  mergeModelOptionSelection,
  type ModelSelection,
} from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { formatOptionValue } from "@/features/thread/composer-options";
import { SettingsSelect, SettingsSwitch } from "@/components/ui/settings-control-rows";
import type { ProvidersSettingsState } from "./settings-types";
import {
  ModelPreferencesContext,
  useModelPreferences,
  usePreferences,
  type SavedPreferences,
} from "./model-preferences-context";
export type { SavedPreferences } from "./model-preferences-context";

const AUTO_MODEL_VALUE = "__auto__";

export function ModelPreferences({
  state,
  children,
  saved,
}: {
  state: ProvidersSettingsState;
  children: ReactNode;
  saved?: SavedPreferences | undefined;
}) {
  return (
    <ModelPreferencesContext.Provider value={usePreferences(state, saved)}>
      {children}
    </ModelPreferencesContext.Provider>
  );
}
export function ModelPicker({
  scope,
  inherit = false,
  groupReset = false,
  envLocked,
  description,
}: {
  scope: string;
  inherit?: boolean;
  groupReset?: boolean;
  envLocked?: SettingsEnvLock | undefined;
  description?: string | undefined;
}) {
  const { t } = useTranslation("settings");
  const { t: workbench } = useTranslation("workbench");
  const { values, select, models, hidden, instances } = useModelPreferences();
  const value = values[scope];
  const modelLabel = (item: (typeof models)[number]) => {
    const provider = instances.find(
      (instance) => instance.instanceId === item.instanceId,
    );
    return (provider ? instanceLabel(instances, provider) : item.instanceId) + " · " + item.label;
  };
  const model = models.find(
    (m) => m.instanceId === value?.instanceId && m.model === value.model,
  );
  const global = values.global;
  const globalModel = models.find(
    (m) => m.instanceId === global?.instanceId && m.model === global.model,
  );
  const inherited = [
    globalModel && modelLabel(globalModel),
    ...(globalModel?.descriptors ?? []).flatMap((d) => {
      if (d.type !== "select" || d.id === "serviceTier") return [];
      const option = d.options.find(
        (o) =>
          o.id ===
          (global?.options?.find((entry) => entry.id === d.id)?.value ??
            d.currentValue),
      );
      return option ? [formatOptionValue(d.id, option.id, d, workbench)] : [];
    }),
  ]
    .filter(Boolean)
    .join(" · ");
  const fallback = inherit
    ? inherited || t("automaticModel")
    : t("automaticModel");
  const set = (next: ModelSelection | null) => select(scope, next);
  const modelOptions = [
    {
      value: AUTO_MODEL_VALUE,
      label: fallback,
      description: inherit ? t("inheritGlobal") : undefined,
    },
    ...models
      .filter((m) => !hidden[m.key] || model === m)
      .map((m) => ({
        value: m.key,
        label: modelLabel(m),
      })),
  ];

  return (
    <>
      <SettingsRow
        id={inherit ? "settings-project-model" : "settings-row-default-model"}
        className="clear-both"
        title={t(inherit ? "projectModel" : "providersDefaultModelTitle")}
        description={description}
        envLocked={envLocked}
        isModified={!groupReset && Boolean(value)}
        onReset={() => set(null)}
        resetLabel={t("resetRow")}
        control={
          <SettingsSelect
            aria-label={t(inherit ? "projectModel" : "providersDefaultModelTitle")}
            size="md"
            value={model?.key ?? AUTO_MODEL_VALUE}
            onValueChange={(nextKey) => {
              if (nextKey === AUTO_MODEL_VALUE) {
                set(null);
                return;
              }
              const m = models.find((item) => item.key === nextKey);
              set(m ? { instanceId: m.instanceId, model: m.model } : null);
            }}
            options={modelOptions}
          />
        }
      />
      {model?.descriptors.map((d) => {
        if (!value) return null;
        const saved = value.options?.find(
          (option) => option.id === d.id,
        )?.value;
        const fastTier =
          d.id === "fast" &&
          d.type === "boolean" &&
          instances.some(
            (instance) =>
              instance.instanceId === value.instanceId &&
              instance.driver === "codex",
          );
        if (d.id === "serviceTier" || fastTier) {
          const defaultTier =
            d.type === "select"
              ? (d.options.find((option) => option.isDefault)?.id ??
                d.currentValue ??
                "default")
              : (d.currentValue ?? false);
          if (saved === undefined || saved === defaultTier) return null;
          return (
            <div
              key={d.id}
              inert={Boolean(envLocked)}
              className="flex items-center gap-1.5 text-sm text-secondary"
            >
              <span>
                {workbench("serviceTier")} ·{" "}
                {formatOptionValue(d.id, saved, d, workbench)}
              </span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  const { options, ...selection } = value;
                  const remaining = options?.filter(
                    (option) => option.id !== d.id,
                  );
                  set(
                    remaining?.length
                      ? { ...selection, options: remaining }
                      : selection,
                  );
                }}
              >
                {t("resetRow")}
              </Button>
            </div>
          );
        }
        const change = (v: string | boolean) =>
          set({
            ...value,
            options: mergeModelOptionSelection(value.options, d.id, v),
          });
        const v = saved ?? d.currentValue;
        if (d.type === "boolean") {
          return (
            <SettingsRow key={d.id} title={d.label} inlineControl envLocked={envLocked}
              control={<SettingsSwitch aria-label={d.label} checked={v === true} onCheckedChange={change} />} />
          );
        }
        const label =
          isReasoningOptionId(d.id) || d.role === "reasoning"
            ? workbench("reasoningEffort")
            : d.label;
        const selectedOption = String(
          v ?? d.options.find((o) => o.isDefault)?.id ?? d.options[0]?.id ?? "",
        );
        return (
          <SettingsRow key={d.id} title={label} envLocked={envLocked} control={
            <SettingsSelect
              aria-label={label}
              size="md"
              value={selectedOption}
              onValueChange={(nextOption) => change(nextOption)}
              options={d.options.map((o) => ({
                value: o.id,
                label: formatOptionValue(d.id, o.id, d, workbench),
              }))}
            />
          } />
        );
      })}
    </>
  );
}
