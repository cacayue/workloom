import { createContext, useContext, useState, type ReactNode } from "react";
import {
  isReasoningOptionId,
  mergeModelOptionSelection,
  type ModelSelection,
} from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { formatOptionValue } from "@/features/thread/composer-options";
import { Select } from "@/components/ui/select";
import type { ProvidersSettingsState } from "./settings-types";

const AUTO_MODEL_VALUE = "__auto__";

export interface SavedPreferences {
  values: Record<string, ModelSelection | null>;
  favorites: Record<string, boolean>;
  hidden: Record<string, boolean>;
  modes: Record<string, string>;
  select(scope: string, value: ModelSelection | null): void;
  flag(key: string, field: "favorites" | "hidden"): void;
  mode(key: string, value: string): void;
}

function usePreferences(
  state: ProvidersSettingsState,
  saved?: SavedPreferences,
) {
  const [values, setValues] = useState<Record<string, ModelSelection | null>>({
    global: state.defaultModel,
    ...Object.fromEntries(
      state.instances.map((i) => [
        "provider:" + i.instanceId,
        i.defaultModel ?? null,
      ]),
    ),
  });
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [modes, setModes] = useState<Record<string, string>>({});
  const models = state.instances
    .flatMap((instance) => [
      ...state.availableModels.filter(
        (m) => m.instanceId === instance.instanceId,
      ),
      ...instance.customModels.map((entry) => {
        const m = typeof entry === "string" ? { slug: entry } : entry;
        return {
          key: instance.instanceId + ":" + m.slug,
          instanceId: instance.instanceId,
          model: m.slug,
          label: instance.displayName + " · " + (m.name ?? m.slug),
          descriptors: m.capabilities?.optionDescriptors ?? [],
        };
      }),
    ])
    .sort(
      (a, b) =>
        Number(!!(saved ?? { favorites }).favorites[b.key]) -
        Number(!!(saved ?? { favorites }).favorites[a.key]),
    );
  return {
    models,
    instances: state.instances,
    ...(saved ?? {
      values,
      favorites,
      hidden,
      modes,
      select: (scope: string, value: ModelSelection | null) =>
        setValues((p) => ({ ...p, [scope]: value })),
      flag: (key: string, field: "favorites" | "hidden") =>
        (field === "favorites" ? setFavorites : setHidden)((p) => ({
          ...p,
          [key]: !p[key],
        })),
      mode: (key: string, value: string) =>
        setModes((p) => ({ ...p, [key]: value })),
    }),
  };
}
const Context = createContext<ReturnType<typeof usePreferences> | null>(null);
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
    <Context.Provider value={usePreferences(state, saved)}>
      {children}
    </Context.Provider>
  );
}
export function useModelPreferences() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing model preferences");
  return value;
}
export function ModelPicker({
  scope,
  instanceId,
  inherit = false,
}: {
  scope: string;
  instanceId?: string;
  inherit?: boolean;
}) {
  const { t } = useTranslation("settings");
  const { t: workbench } = useTranslation("workbench");
  const { values, select, models, hidden } = useModelPreferences();
  const value = values[scope];
  const model = models.find(
    (m) => m.instanceId === value?.instanceId && m.model === value.model,
  );
  const global = values.global;
  const globalModel = models.find(
    (m) => m.instanceId === global?.instanceId && m.model === global.model,
  );
  const inherited = [
    globalModel?.label,
    ...(globalModel?.descriptors ?? []).flatMap((d) => {
      if (d.type !== "select") return [];
      const option = d.options.find((o) => o.id ===
        (global?.options?.find((entry) => entry.id === d.id)?.value ?? d.currentValue));
      return option ? [formatOptionValue(d.id, option.id, d, workbench)] : [];
    }),
  ]
    .filter(Boolean)
    .join(" · ");
  const fallback = inherit
    ? t("inheritGlobal") + " · " + (inherited || t("automaticModel"))
    : t("automaticModel");
  const set = (next: ModelSelection | null) => select(scope, next);
  const modelOptions = [
    { value: AUTO_MODEL_VALUE, label: fallback },
    ...models
      .filter(
        (m) =>
          (!instanceId || instanceId === m.instanceId) &&
          (!hidden[m.key] || model === m),
      )
      .map((m) => ({
        value: m.key,
        label: m.label,
      })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        aria-label={t("providersDefaultModelTitle")}
        size="md"
        className="w-auto min-w-[200px] max-w-full"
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
      {model?.descriptors.map((d) => {
        if (!value) return null;
        const change = (v: string | boolean) =>
          set({
            ...value,
            options: mergeModelOptionSelection(value.options, d.id, v),
          });
        const v =
          value.options?.find((o) => o.id === d.id)?.value ?? d.currentValue;
        if (d.type === "boolean") {
          return (
            <label key={d.id} className="flex items-center gap-1.5 text-xs text-secondary">
              <input
                type="checkbox"
                checked={v === true}
                onChange={(e) => change(e.target.checked)}
              />
              <span>{d.label}</span>
            </label>
          );
        }
        const label = isReasoningOptionId(d.id) || d.role === "reasoning" ? workbench("reasoningEffort") : d.label;
        const selectedOption = String(
          v ?? d.options.find((o) => o.isDefault)?.id ?? d.options[0]?.id ?? "",
        );
        return (
          <div key={d.id} className="flex items-center gap-1.5 text-xs">
            <span className="shrink-0 text-secondary">{label}</span>
            <Select
              aria-label={label}
              size="md"
              className="w-auto min-w-[96px]"
              value={selectedOption}
              onValueChange={(nextOption) => change(nextOption)}
              options={d.options.map((o) => ({
                value: o.id,
                label: formatOptionValue(d.id, o.id, d, workbench),
              }))}
            />
          </div>
        );
      })}
      {value && (
        <Button size="xs" variant="ghost" onClick={() => set(null)}>
          {t("resetRow")}
        </Button>
      )}
    </div>
  );
}
