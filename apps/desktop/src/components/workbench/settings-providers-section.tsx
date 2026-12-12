import { AddInstance, InstanceActions, LoginGuide, type InstanceControls } from "./provider-instance-controls";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { useModelPreferences } from "./model-preferences-context";
import { ModelPicker } from "./settings-model-picker";
import { Input } from "@base-ui/react/input";
import { Switch } from "@base-ui/react/switch";
import type { CustomModelSetting, RuntimeMode } from "@workloom/contracts";
import { Plus, RefreshCw, Star, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSelectRow } from "@/components/ui/settings-primitives";
import type { ProviderInstanceFormItem, ProvidersSettingsState } from "./settings-types";

function parseCustomModel(model: CustomModelSetting): {
  readonly slug: string;
  readonly name?: string | undefined;
} {
  return typeof model === "string" ? { slug: model } : model;
}

const RUNTIME_MODE_LABEL_KEYS = {
  "read-only": "workbench:runtimeRead",
  "approval-required": "workbench:runtimeAsk",
  "auto-accept-edits": "workbench:runtimeEdit",
  auto: "workbench:runtimeAuto",
  "full-access": "workbench:runtimeFull",
} as const satisfies Record<RuntimeMode, string>;

function Toggle({ label, checked, disabled, change }: {
  label: string; checked: boolean; disabled?: boolean; change: (value: boolean) => void;
}) {
  return <Switch.Root aria-label={label} checked={checked} disabled={disabled} onCheckedChange={change}
    className="flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border border-strong bg-canvas p-0.5 disabled:cursor-not-allowed data-checked:border-ink data-checked:bg-ink">
    <Switch.Thumb className="size-2.5 rounded-full bg-muted motion-safe:transition-transform data-checked:translate-x-3 data-checked:bg-ink-fg" />
  </Switch.Root>;
}

function InstanceStatus({ instance, controls }: { instance: ProviderInstanceFormItem; controls: InstanceControls | undefined }) {
  const { t } = useTranslation("settings");
  const feedback = controls?.feedback[instance.instanceId];
  if (!instance.enabled) return t("providersStatusDisabled");
  if (feedback === "pending" || instance.status === "pending") return t("instancePending");
  if (feedback === "failed" || instance.status === "error") return <span className="text-danger">{t("checkFailed")}</span>;
  return instance.auth?.status === "authenticated" ? [t("authenticated"), instance.auth.label].filter(Boolean).join(" · ")
    : t(instance.auth?.status === "unauthenticated" ? "notAuthenticated" : "authUnconfirmed");
}

function BlurCommitTextInput({
  id,
  value,
  placeholder,
  disabled,
  error,
  required,
  blurHint,
  savedHint,
  onCommit,
}: {
  readonly id: string;
  readonly value: string;
  readonly placeholder: string;
  readonly disabled?: boolean | undefined;
  readonly error?: string | undefined;
  readonly required?: boolean;
  readonly blurHint: string;
  readonly savedHint: string;
  readonly onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  const [savedFlash, setSavedFlash] = useState(false);

  if (synced !== value) {
    setSynced(value);
    setDraft(value);
  }

  const dirty = draft.trim() !== value.trim();

  function commit() {
    const trimmed = draft.trim();
    if ((required && !trimmed) || trimmed === value.trim()) {
      setDraft(value);
      return;
    }
    onCommit(trimmed);
    setSavedFlash(true);
  }

  return (
    <div className="w-[min(52cqw,220px)] min-w-0 space-y-1">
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
          setSavedFlash(false);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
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
      ) : savedFlash ? (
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
  const { t: tw } = useTranslation("workbench");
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

  const filtered = catalog.filter(m => (m.label + " " + m.model).toLowerCase().includes(filter.toLowerCase()));
  const visible = catalog.filter(m => !hidden[m.key]);
  const id = instance.instanceId;
  return (
    <div className="min-w-0 space-y-1 py-3 text-xs [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2 px-4">
        <ProviderGlyph driver={instance.driver} className="size-5" />
        <h3 className="min-w-0 flex-1 text-sm font-semibold">{instance.displayName}</h3>
        {instance.version && <code className="text-secondary">v{instance.version}</code>}
        {controls && <InstanceActions controls={controls} instance={instance} />}
      </div>
      <div className="px-4 pb-2 text-secondary"><InstanceStatus instance={instance} controls={controls} /></div>
      {controls && <LoginGuide controls={controls} instance={instance} />}
      {controls && <SettingsRow className="py-2" inlineControl title={t("displayName")} titleFor={"name-" + id}
        control={<BlurCommitTextInput required id={"name-" + id} value={instance.displayName} placeholder={instance.displayName}
          blurHint={t("providersBlurHint")} savedHint={t("providersSavedHint")}
          onCommit={name => controls.rename(id, name)} />} />}
      {(!controls || fields?.some(field => field !== "customModels")) &&
        <h4 className="border-t border-hairline px-4 pt-3 font-semibold">{t("environment")}</h4>}
      {(!controls || fields?.includes("binaryPath")) && <SettingsRow
        className="py-2" inlineControl description={t("binaryHint")} title={t("providersBinaryPath")}
        titleFor={`provider-${instance.instanceId}-binary`}
        envLocked={instance.envLocks?.binaryPath}
        control={
          <BlurCommitTextInput
            id={`provider-${instance.instanceId}-binary`}
            value={instance.binaryPath}
            placeholder={t("providersBinaryPlaceholder")}
            disabled={Boolean(instance.envLocks?.binaryPath)}
            error={instance.binaryPathError}
            blurHint={t("providersBlurHint")}
            savedHint={t("providersSavedHint")}
            onCommit={(next) => onCommitField("binaryPath", next)}
          />
        }
      />}

      {(!controls || fields?.includes("homePath")) && <SettingsRow
        className="py-2" inlineControl description={t("homeHint")} title={t("providersHomePath")}
        titleFor={`provider-${instance.instanceId}-home`}
        envLocked={instance.envLocks?.homePath}
        control={
          <BlurCommitTextInput
            id={`provider-${instance.instanceId}-home`}
            value={instance.homePath}
            placeholder={t("providersHomePlaceholder")}
            disabled={Boolean(instance.envLocks?.homePath)}
            error={instance.homePathError}
            blurHint={t("providersBlurHint")}
            savedHint={t("providersSavedHint")}
            onCommit={(next) => onCommitField("homePath", next)}
          />
        }
      />}

      {(!controls || fields?.includes("launchArgs")) && <SettingsRow
        className="py-2" inlineControl description={t("argsHint")} title={t("providersLaunchArgs")}
        titleFor={`provider-${instance.instanceId}-args`}
        envLocked={instance.envLocks?.launchArgs}
        control={
          <BlurCommitTextInput
            id={`provider-${instance.instanceId}-args`}
            value={instance.launchArgs}
            placeholder={t("providersLaunchArgsPlaceholder")}
            disabled={Boolean(instance.envLocks?.launchArgs)}
            error={instance.launchArgsError}
            blurHint={t("providersBlurHint")}
            savedHint={t("providersSavedHint")}
            onCommit={(next) => onCommitField("launchArgs", next)}
          />
        }
      />}

      <details className="px-4 py-2">
        <summary className="cursor-pointer text-secondary">{t("providerModel")}</summary>
        <ModelPicker scope={"provider:" + id} instanceId={id} />
      </details>
      <div className="space-y-2 border-t border-hairline px-4 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h4 className="font-semibold">{t("modelCatalog")}</h4>
          <span className="text-secondary">{t("catalogCount", { total: catalog.length, hidden: catalog.length - visible.length })}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Input aria-label={t("filterModels")} placeholder={t("filterModels")} value={filter} onValueChange={setFilter}
            className="h-7 min-w-24 flex-1 rounded-md border border-hairline bg-canvas px-2" />
          <Button size="sm" disabled={!visible.length} onClick={() => hideModels(id, visible.map(m => m.model))}>{t("hideAll")}</Button>
          {(!controls || fields?.includes("customModels")) && <Button size="sm" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            <Plus className="size-3.5" />{t("customModel")}</Button>}
        </div>
        {adding && <form className="flex gap-2" onSubmit={event => { event.preventDefault(); submitModel(); }}>
          <Input value={newModelSlug} onValueChange={setNewModelSlug} aria-label={t("providersCustomModelSlugPlaceholder")}
            placeholder={t("providersCustomModelSlugPlaceholder")} className="h-7 min-w-0 flex-1 rounded-md border border-hairline bg-canvas px-2 font-mono-code" />
          <Button variant="outline" size="sm" type="submit" disabled={!newModelSlug.trim() || catalog.some(m => m.model === newModelSlug.trim())}>{t("providersAddModel")}</Button>
        </form>}
        {!filtered.length && <p className="py-2 text-secondary">{t("noMatches")}</p>}
        {[false, true].map(off => {
          const rows = filtered.filter(m => Boolean(hidden[m.key]) === off);
          return rows.length > 0 && <div key={String(off)} className={off ? "border-t border-hairline pt-3 text-secondary" : ""}>
            {off && <p className="mb-1">{t("hiddenGroup")}</p>}
            {rows.map(m => <div key={m.key} className="flex items-center gap-1.5 py-2">
              <Button size="iconSm" aria-label={t("favoriteModel") + " " + m.model} aria-pressed={!!favorites[m.key]}
                onClick={() => flag(m.key, "favorites")}><Star className={favorites[m.key] ? "fill-current text-amber" : ""} /></Button>
              <div className="min-w-0 flex-1">
                <strong>{m.label.split(" · ").at(-1)}</strong> <code className="text-secondary">{m.model}</code>
                <div className="flex flex-wrap gap-1">{m.descriptors.map(d => <Badge key={d.id} tone="neutral">
                  {d.id === "reasoningEffort" ? tw("reasoningEffort") : d.id === "fastMode" ? tw("fastMode") : d.label}
                </Badge>)}</div>
              </div>
              {(!controls || fields?.includes("customModels")) && instance.customModels.some(c => parseCustomModel(c).slug === m.model) &&
                <Button size="iconSm" aria-label={t("providersRemoveModel", { slug: m.model })} onClick={() => onRemoveCustomModel(m.model)}><X /></Button>}
              <Toggle label={t("showModel") + " " + m.model} checked={!off} change={() => flag(m.key, "hidden")} />
            </div>)}
          </div>;
        })}
      </div>
    </div>
  );
}

export interface SettingsProvidersSectionProps {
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
  state,
  onChangeDefaultRuntimeMode,
  onResetDefaultRuntimeMode,
  onToggleProviderEnabled,
  onCommitProviderField,
  onAddCustomModel,
  onRemoveCustomModel,
}: SettingsProvidersSectionProps) {
  const { t } = useTranslation(["settings", "workbench"]);

  const [selected, select] = useState("");
  const [adding, setAdding] = useState(false);
  const { controls, instances } = state;
  const active = instances.find(i => i.instanceId === selected) ?? instances[0];
  const pending = instances.some(i => controls?.feedback[i.instanceId] === "pending");
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-1">
        <h2 className="text-section font-semibold">{t("providersHeading")}</h2>
        {controls && <>
          <Button size="iconSm" aria-label={t("instanceAdd")} onClick={() => setAdding(!adding)}><Plus /></Button>
          <Button className="ml-auto" size="sm" disabled={pending || !instances.some(i => i.enabled)} onClick={() => controls.refresh()}>
            <RefreshCw className={pending ? "size-3.5 motion-safe:animate-spin" : "size-3.5"} />
            {pending ? t("instancePending") : controls.checked ? t("checkedAt", { time: controls.checked }) : t("refreshAll")}
          </Button>
        </>}
      </div>
      <details id="settings-providers-defaults">
        <summary className="cursor-pointer text-secondary">{t("providersDefaultsGroup")}</summary>
        <SettingsRow
          id="settings-row-default-model"
          title={t("providersDefaultModelTitle")}
          envLocked={state.envLocks?.defaultModelKey}
          description={t("providersDefaultModelDesc")}
        >
          <ModelPicker scope="global" />
        </SettingsRow>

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
          isModified={state.defaultRuntimeMode !== "auto"}
          resetLabel={t("resetRow")}
          onReset={onResetDefaultRuntimeMode}
          envLocked={state.envLocks?.defaultRuntimeMode}
        />
      </details>
      {controls && (adding || !active) && <AddInstance controls={controls} instances={instances} />}
      {active && <div className="grid grid-cols-1 rounded-lg border border-hairline bg-surface md:@[820px]/settings-shell:grid-cols-[240px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-1 rounded-lg bg-subtle p-2 md:@[820px]/settings-shell:border-r border-hairline">
          {instances.map(i => <div key={i.instanceId} className={"flex items-center gap-2 rounded-md pr-2 " +
            (active === i ? "bg-active" : "hover:bg-hover")}>
            <button type="button" aria-current={active === i} onClick={() => select(i.instanceId)}
              className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 p-2 text-left">
              <ProviderGlyph driver={i.driver} className="size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate font-medium" title={i.displayName}>{i.displayName} {i.version && <code className="text-meta text-secondary">v{i.version}</code>}</span>
                <span className="mt-1 block truncate text-meta text-secondary"><InstanceStatus instance={i} controls={controls} /></span>
              </span>
            </button>
            <Toggle label={t("providersEnabledLabel") + " " + i.displayName} checked={i.enabled} disabled={!!i.envLocks?.enabled}
              change={enabled => onToggleProviderEnabled(i.instanceId, enabled)} />
          </div>)}
          {controls && <Button size="sm" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus />{t("addProvider")}</Button>}
        </div>
        <ProviderInstanceCard controls={controls} key={active.instanceId} instance={active}
          onCommitField={(field, value) => onCommitProviderField(active.instanceId, field, value)}
          onAddCustomModel={slug => onAddCustomModel(active.instanceId, slug)}
          onRemoveCustomModel={slug => onRemoveCustomModel(active.instanceId, slug)} />
      </div>}
    </div>
  );
}
