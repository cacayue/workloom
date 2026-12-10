import { createContext, useContext, useState, type ReactNode } from "react";
import {
  mergeModelOptionSelection,
  type ModelSelection,
} from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import type { ProvidersSettingsState } from "./settings-types";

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
    ...(globalModel?.descriptors ?? []).flatMap((d) =>
      d.type === "select"
        ? [
            d.options.find(
              (o) =>
                o.id ===
                (global?.options?.find((o) => o.id === d.id)?.value ??
                  d.currentValue),
            )?.label,
          ]
        : [],
    ),
  ]
    .filter(Boolean)
    .join(" · ");
  const fallback = inherit
    ? t("inheritGlobal") + " · " + (inherited || t("automaticModel"))
    : t("automaticModel");
  const set = (next: ModelSelection | null) => select(scope, next);
  const style =
    "rounded-md border border-hairline bg-canvas px-2 py-1 text-xs text-primary";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={t("providersDefaultModelTitle")}
        className={style}
        value={model?.key ?? ""}
        onChange={(e) => {
          const m = models.find((item) => item.key === e.target.value);
          set(m ? { instanceId: m.instanceId, model: m.model } : null);
        }}
      >
        <option value="">{fallback}</option>
        {models
          .filter(
            (m) =>
              (!instanceId || instanceId === m.instanceId) &&
              (!hidden[m.key] || model === m),
          )
          .map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
      </select>
      {model?.descriptors.map((d) => {
        if (!value) return null;
        const change = (v: string | boolean) =>
          set({
            ...value,
            options: mergeModelOptionSelection(value.options, d.id, v),
          });
        const v =
          value.options?.find((o) => o.id === d.id)?.value ?? d.currentValue;
        return (
          <label key={d.id} className="flex items-center gap-1 text-xs">
            {d.label}
            {d.type === "boolean" ? (
              <input
                type="checkbox"
                checked={v === true}
                onChange={(e) => change(e.target.checked)}
              />
            ) : (
              <select
                className={style}
                value={String(
                  v ?? d.options.find((o) => o.isDefault)?.id ?? "",
                )}
                onChange={(e) => change(e.target.value)}
              >
                {d.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </label>
        );
      })}
      {value && (
        <button
          className="text-xs text-secondary underline"
          onClick={() => set(null)}
        >
          {t("resetRow")}
        </button>
      )}
    </div>
  );
}
