import { RUNTIME_MODE_LABEL_KEYS } from "./runtime-mode-labels";
import { LoginGuide, type InstanceControls } from "./provider-instance-controls";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { useModelPreferences } from "./model-preferences-context";
import { ModelPicker } from "./settings-model-picker";
import { Input } from "@base-ui/react/input";
import { SettingsSwitch } from "@/components/ui/settings-control-rows";
import { defaultServerSettings, type CustomModelSetting, type RuntimeMode } from "@workloom/contracts";
import { Plus, RotateCcw, Star, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSelectRow } from "@/components/ui/settings-primitives";
import type { ProviderInstanceFormItem, ProvidersSettingsState } from "./settings-types";

function parseCustomModel(model: CustomModelSetting): {
  readonly slug: string;
  readonly name?: string | undefined;
} {
  return typeof model === "string" ? { slug: model } : model;
}

function BlurCommitTextInput({
  id,
  value,
  placeholder,
  disabled,
  error,
  blurHint,
  savedHint,
  onCommit,
}: {
  readonly id: string;
  readonly value: string;
  readonly placeholder: string;
  readonly disabled?: boolean | undefined;
  readonly error?: string | undefined;
  readonly blurHint: string;
  readonly savedHint: string;
  readonly onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  const [submitted, setSubmitted] = useState<string>();

  if (synced !== value) {
    setSynced(value);
    setDraft(value);
  }

  const dirty = draft.trim() !== value.trim();

  function commit() {
    const trimmed = draft.trim();
    if (trimmed === value.trim()) {
      setDraft(value);
      return;
    }
    setSubmitted(trimmed);
    onCommit(trimmed);
  }

  return (
    <div className="w-full min-w-0 space-y-1">
      <Input
        id={id}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={Boolean(error) || undefined}
        onValueChange={(next) => {
          setDraft(next);
          setSubmitted(undefined);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape" && draft !== value) {
            event.stopPropagation();
            event.preventDefault();
            setDraft(value);
          }
        }}
        className="h-8 w-full rounded-md border border-hairline bg-canvas px-2.5 font-mono-code text-xs text-primary placeholder:text-muted focus:border-strong disabled:cursor-not-allowed"
      />
      {error ? (
        <p role="alert" className="text-[11px] text-danger">
          {error}
        </p>
      ) : dirty ? (
        <p className="text-[11px] text-muted">{blurHint}</p>
      ) : submitted === value ? (
        <p className="text-[11px] text-sage">{savedHint}</p>
      ) : null}
    </div>
  );
}

function ProviderInstanceCard({
  controls,
  instance,
  onCommitField,
  onAddCustomModel,
  onRemoveCustomModel,
}: {
  readonly controls?: InstanceControls | undefined;
  readonly instance: ProviderInstanceFormItem;
  readonly onCommitField: (field: "binaryPath" | "homePath" | "launchArgs", value: string) => void;
  readonly onAddCustomModel: (slug: string) => void;
  readonly onRemoveCustomModel: (slug: string) => void;
}) {
  const { t } = useTranslation("settings");
  const [newModelSlug, setNewModelSlug] = useState("");
  const fields = controls?.drivers.find(info => info.driverKind === instance.driver)?.editableFields;
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);

  const { models, favorites, flag, hidden, hideModels } = useModelPreferences();
  const catalog = models.filter((m) => m.instanceId === instance.instanceId);
  function submitModel() {
    const trimmed = newModelSlug.trim();
    if (!trimmed || catalog.some((m) => m.model === trimmed)) return;
    onAddCustomModel(trimmed);
    setNewModelSlug("");
  }

  const compactName = instance.displayName.length > 32;
  const query = filter.trim().toLowerCase();
  const filtered = catalog.filter(m => (m.label + " " + m.model).toLowerCase().includes(query));
  const visible = filtered.filter(m => !hidden[m.key]);
  const id = instance.instanceId;
  const launchFields = ([
    { key: "binaryPath", suffix: "binary", label: t("providersBinaryPath"),
      placeholder: instance.driver === "codex" || instance.driver === "pi" ? instance.driver : t("providersBinaryPlaceholder"),
      runtime: instance.executablePath && `${t("runtimeExecutable")}: ${instance.executablePath}` },
    { key: "homePath", suffix: "home", label: t("providersHomePath"),
      placeholder: t("providersHomePlaceholder"),
      runtime: instance.runtimeHome && `${t("runtimeHome")}: ${instance.runtimeHome}` },
    { key: "launchArgs", suffix: "args", label: t("providersLaunchArgs"),
      placeholder: t("providersLaunchArgsPlaceholder"), runtime: undefined },
  ] as const).filter(({ key }) => !controls || fields?.includes(key));
  const count = launchFields.filter(({ key }) => instance[key].trim()).length;
  const invalidPath = launchFields.some(({ key }) => key !== "launchArgs" && instance[`${key}Error`]);
  const summary = invalidPath ? t("invalidProviderPath")
    : count ? t("customLaunchFields", { total: count }) : t("launchDefaults");
  return (
    <div className="min-w-0 space-y-1 py-3 text-xs [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2 px-4">
        <ProviderGlyph driver={instance.driver} className="size-5" />
        {compactName ? <details className="group/name min-w-0 flex-1">
          <summary className="settings-fold">
            <span className="line-clamp-2 group-open/name:line-clamp-none">{instance.displayName}</span>
          </summary>
        </details> : <h2 className="min-w-0 flex-1 text-page-title font-semibold">{instance.displayName}</h2>}
      </div>
      {controls && <LoginGuide controls={controls} instance={instance} />}
      <details open={instance.enabled && instance.status === "error" && instance.auth?.status !== "unauthenticated"} className="px-4 py-2">
        <summary className="settings-fold after:ml-0!">
          {t("advancedSettings")}
          <span className={invalidPath ? "ml-auto text-danger" : "ml-auto text-secondary"}>{summary}</span>
        </summary>
        <div className="space-y-1 px-2 pt-1">
          {launchFields.map(({ key, suffix, label, placeholder, runtime }) => {
            const inputId = `provider-${id}-${suffix}`;
            const lock = instance.envLocks?.[key];
            const reset = `${t("resetRow")}: ${label}`;
            return (
              <div key={key} className="grid grid-cols-[5rem_minmax(0,1fr)_1.75rem] items-start gap-1">
                <label htmlFor={inputId} className="py-2">{label}</label>
                <div className="min-w-0" title={runtime || undefined}>
                  <BlurCommitTextInput
                    id={inputId}
                    value={instance[key]}
                    placeholder={placeholder}
                    disabled={Boolean(lock)}
                    error={instance[`${key}Error`]}
                    blurHint={t("providersBlurHint")}
                    savedHint={t("providersSavedHint")}
                    onCommit={(next) => onCommitField(key, next)}
                  />
                  {lock && <p>{lock.label} <code>{lock.varName}</code></p>}
                </div>
                {!lock && instance[key].trim() && (
                  <Button size="sm" className="mt-0.5 size-7 p-0" title={reset} aria-label={reset}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onCommitField(key, "")}>
                    <RotateCcw className="size-3.5" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </details>
      {instance.enabled && <div className="space-y-2 border-t border-hairline px-4 pt-3">
        <div className="flex flex-wrap items-center gap-1">
          <Input aria-label={t("filterModels")} placeholder={t("filterModels")} value={filter} onValueChange={setFilter}
            className="h-8 min-w-28 flex-1 rounded-md border border-strong bg-canvas px-2.5 text-ui" />
          <Button size="sm" disabled={!visible.length} onClick={() => hideModels(id, visible.map(m => m.model))}>{t(query ? "hideMatching" : "hideAll")}</Button>
          {(!controls || fields?.includes("customModels")) && <Button size="sm" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            <Plus className="size-3.5" />{t("customModel")}</Button>}
        </div>
        {adding && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); submitModel(); }}>
          <Input value={newModelSlug} onValueChange={setNewModelSlug} aria-label={t("providersCustomModelSlugPlaceholder")}
            placeholder={t("providersCustomModelSlugPlaceholder")} className="h-8 min-w-0 flex-1 rounded-md border border-strong bg-canvas px-2.5 font-mono-code" />
          <Button variant="outline" size="sm" type="submit" disabled={!newModelSlug.trim() || catalog.some(m => m.model === newModelSlug.trim())}>{t("providersAddModel")}</Button>
        </form>}
        {query && !filtered.length && <p className="py-2 text-secondary">{t("noMatches")}</p>}
        {[false, true].map(off => {
          const rows = filtered.filter(m => Boolean(hidden[m.key]) === off);
          if (!rows.length) return null;
          const items = rows.map(m => <div key={m.key} className="flex items-center gap-1.5 py-2">
              <Button size="iconSm" aria-label={t("favoriteModel") + " " + m.model} aria-pressed={!!favorites[m.key]}
                onClick={() => flag(m.key, "favorites")}><Star className={favorites[m.key] ? "fill-current text-amber" : ""} /></Button>
              <div className="min-w-0 flex-1">
                <strong className="break-words text-ui font-medium">{m.label}</strong>
              </div>
              {(!controls || fields?.includes("customModels")) && instance.customModels.some(c => parseCustomModel(c).slug === m.model) &&
                <Button size="iconSm" aria-label={t("providersRemoveModel", { slug: m.model })} onClick={() => onRemoveCustomModel(m.model)}><X /></Button>}
              <SettingsSwitch aria-label={t("showModel") + " " + m.model} checked={!off} onCheckedChange={() => flag(m.key, "hidden")} />
            </div>);
          if (!off) return <div key="visible">{items}</div>;
          return <details key="hidden" open={Boolean(query)} className="border-t border-hairline pt-3 text-secondary">
            <summary className="settings-fold">{t("hiddenGroup")} ({rows.length})</summary>
            {items}
          </details>;
        })}
      </div>}
    </div>
  );
}

export interface SettingsProvidersSectionProps {
  readonly selected: string;
  readonly select: (id: string) => void;
  readonly state: ProvidersSettingsState;
  readonly onChangeDefaultRuntimeMode: (mode: RuntimeMode) => void;
  readonly onResetDefaultRuntimeMode: () => void;
  readonly onToggleProviderEnabled: (instanceId: string, enabled: boolean) => void;
  readonly onCommitProviderField: (
    instanceId: string,
    field: "binaryPath" | "homePath" | "launchArgs",
    value: string,
  ) => void;
  readonly onAddCustomModel: (instanceId: string, slug: string) => void;
  readonly onRemoveCustomModel: (instanceId: string, slug: string) => void;
}

export function SettingsProvidersSection({
  selected, select,
  state,
  onChangeDefaultRuntimeMode,
  onResetDefaultRuntimeMode,
  onToggleProviderEnabled,
  onCommitProviderField,
  onAddCustomModel,
  onRemoveCustomModel,
}: SettingsProvidersSectionProps) {
  const { t } = useTranslation(["settings", "workbench"]);

  const { controls, instances } = state;
  const active = instances.find(i => i.instanceId === selected) ?? instances[0];
  return (
    <div className="space-y-6 text-xs">

      <details open id="settings-providers-defaults">
        <summary className="settings-fold px-0 text-page-title font-semibold!">{t("providersDefaultsGroup")}</summary>
        <SettingsRow
          id="settings-row-default-model"
          title={t("providersDefaultModelTitle")}
          envLocked={state.envLocks?.defaultModelKey}
          control={<ModelPicker scope="global" />}
        />

        <SettingsSelectRow<RuntimeMode>
          id="settings-row-default-mode"
          controlId="settings-default-runtime-mode"
          title={t("providersDefaultModeTitle")}
          description={t("providersDefaultModeDesc")}
          value={state.defaultRuntimeMode}
          onValueChange={onChangeDefaultRuntimeMode}
          options={state.supportedRuntimeModes.map((mode) => ({
            value: mode,
            label: t(RUNTIME_MODE_LABEL_KEYS[mode]),
          }))}
          isModified={state.defaultRuntimeMode !== defaultServerSettings.defaultRuntimeMode}
          resetLabel={t("resetRow")}
          onReset={onResetDefaultRuntimeMode}
          envLocked={state.envLocks?.defaultRuntimeMode}
        />
      </details>
      {active && <div className="grid grid-cols-1 md:@[820px]/settings-shell:grid-cols-[208px_minmax(0,1fr)]">
        <div className="min-w-0 self-start space-y-1 rounded-lg bg-subtle p-2">
          {instances.map(i => <div key={i.instanceId} className={"flex items-center gap-2 rounded-md pr-2 " +
            (active === i ? "bg-active" : "hover:bg-hover")}>
            <button type="button" aria-current={active === i} onClick={() => select(i.instanceId)}
              className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 p-2 text-left">
              <ProviderGlyph driver={i.driver} className="size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate font-medium" title={i.displayName}>{i.displayName}</span>
              </span>
            </button>
            <SettingsSwitch aria-label={t("providersEnabledLabel") + " " + i.displayName} checked={i.enabled} disabled={!!i.envLocks?.enabled}
              onCheckedChange={enabled => { select(i.instanceId); onToggleProviderEnabled(i.instanceId, enabled); }} />
          </div>)}
        </div>
        <ProviderInstanceCard controls={controls} key={active.instanceId} instance={active}
          onCommitField={(field, value) => onCommitProviderField(active.instanceId, field, value)}
          onAddCustomModel={slug => onAddCustomModel(active.instanceId, slug)}
          onRemoveCustomModel={slug => onRemoveCustomModel(active.instanceId, slug)} />
      </div>}

    </div>
  );
}
