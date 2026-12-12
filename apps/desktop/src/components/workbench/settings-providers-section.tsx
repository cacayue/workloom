import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { useModelPreferences } from "./model-preferences-context";
import { ModelPicker } from "./settings-model-picker";
import { Input } from "@base-ui/react/input";
import { Switch } from "@base-ui/react/switch";
import type { CustomModelSetting, RuntimeMode } from "@workloom/contracts";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSection, SettingsSelectRow } from "@/components/ui/settings-primitives";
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

const PROVIDER_STATUS_BADGE = {
  ready: { tone: "sage", dot: "sage", key: "providersStatusReady" },
  warning: { tone: "amber", dot: "amber", key: "providersStatusWarning" },
  error: { tone: "danger", dot: "danger", key: "providersStatusError" },
  disabled: { tone: "neutral", dot: "muted", key: "providersStatusDisabled" },
  pending: { tone: "amber", dot: "amber", key: "providersStatusPending" },
} as const;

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
  const [savedFlash, setSavedFlash] = useState(false);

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
    onCommit(trimmed);
    setSavedFlash(true);
  }

  return (
    <div className="w-full min-w-0 space-y-1 @[30rem]/settings-row:min-w-[220px]">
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
  instance,
  onToggleEnabled,
  onCommitField,
  onAddCustomModel,
  onRemoveCustomModel,
}: {
  readonly instance: ProviderInstanceFormItem;
  readonly onToggleEnabled: (enabled: boolean) => void;
  readonly onCommitField: (field: "binaryPath" | "homePath" | "launchArgs", value: string) => void;
  readonly onAddCustomModel: (slug: string) => void;
  readonly onRemoveCustomModel: (slug: string) => void;
}) {
  const { t } = useTranslation("settings");
  const [newModelSlug, setNewModelSlug] = useState("");
  const { t: tw } = useTranslation("workbench");
  const badge = PROVIDER_STATUS_BADGE[instance.status];

  const { models, favorites, flag, hidden } = useModelPreferences();
  const catalog = models.filter((m) => m.instanceId === instance.instanceId);
  function submitModel() {
    const trimmed = newModelSlug.trim();
    if (!trimmed || catalog.some((m) => m.model === trimmed)) return;
    onAddCustomModel(trimmed);
    setNewModelSlug("");
  }

  return (
    <SettingsSection
      id={`settings-provider-${instance.instanceId}`}
      title={instance.displayName}
      description={
        instance.reserved
          ? `${instance.instanceId} · ${instance.driver} · ${t("providersReservedNote")}`
          : `${instance.instanceId} · ${instance.driver}`
      }
      headerAction={
        <div className="flex items-center gap-2.5">
          <ProviderGlyph driver={instance.driver} className="size-4 text-secondary" />
          <Badge tone={badge.tone}>
            <span className="inline-flex items-center gap-1.5">
              <StatusDot tone={badge.dot} />
              <span>{t(badge.key)}</span>
            </span>
          </Badge>
          <Switch.Root
            aria-label={`${t("providersEnabledLabel")} ${instance.displayName}`}
            disabled={Boolean(instance.envLocks?.enabled)}
            checked={instance.enabled}
            onCheckedChange={onToggleEnabled}
            className="flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-strong bg-subtle p-0.5 motion-interactive disabled:cursor-not-allowed data-checked:border-ink data-checked:bg-ink"
          >
            <Switch.Thumb className="size-3.5 rounded-full bg-muted motion-safe:transition-transform data-checked:translate-x-4 data-checked:bg-ink-fg" />
          </Switch.Root>
        </div>
      }
    >
      {instance.auth ? (
        <div className="px-4 py-2.5 text-xs text-secondary">{instance.version && `CLI v${instance.version} · `}{tw(instance.auth.status === "authenticated" ? "authYes" : instance.auth.status === "unauthenticated" ? "authNo" : "authUnknown")}{instance.auth.label && ` (${instance.auth.label})`}</div>
      ) : null}

      <SettingsRow
        title={t("providersBinaryPath")}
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
      />

      <SettingsRow
        title={t("providersHomePath")}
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
      />

      <SettingsRow
        title={t("providersLaunchArgs")}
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
      />

      <SettingsRow title={t("providerModel")} description={t("providerFallback")}>
        <ModelPicker scope={"provider:" + instance.instanceId} instanceId={instance.instanceId} />
      </SettingsRow>
      <SettingsRow title={t("modelCatalog")} titleFor={`provider-${instance.instanceId}-new-model`}>
        <div className="space-y-2.5">
          {catalog.map((m) => (
            <div
              key={m.key}
              className="flex flex-wrap items-center gap-2 border-b border-hairline py-2 text-xs"
            >
              <strong>{m.label.split(" · ").at(-1)}</strong>
              <code className="text-secondary">{m.model}</code>
              {(m.descriptors.length ? m.descriptors.map((d) => d.id === "reasoningEffort" ? tw("reasoningEffort") : d.id === "fastMode" ? tw("fastMode") : d.label) : [t("noReasoning")]).map(
                (label) => (
                  <Badge key={label} tone="neutral">
                    {label}
                  </Badge>
                ),
              )}
              <button
                className="ml-auto"
                aria-label={t("favoriteModel") + " " + m.model}
                aria-pressed={!!favorites[m.key]}
                onClick={() => flag(m.key, "favorites")}
              >
                {favorites[m.key] ? "★" : "☆"}
              </button>
              <label>
                <input
                  type="checkbox"
                  checked={!hidden[m.key]}
                  onChange={() => flag(m.key, "hidden")}
                />{" "}
                {t("showModel")}
              </label>
              {instance.customModels.some((c) => parseCustomModel(c).slug === m.model) && (
                <button
                  aria-label={t("providersRemoveModel", { slug: m.model })}
                  onClick={() => onRemoveCustomModel(m.model)}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          ))}
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              submitModel();
            }}
          >
            <Input
              id={`provider-${instance.instanceId}-new-model`}
              value={newModelSlug}
              onValueChange={setNewModelSlug}
              placeholder={t("providersCustomModelSlugPlaceholder")}
              autoCapitalize="none"
              spellCheck={false}
              className="h-8 min-w-[200px] flex-1 rounded-md border border-hairline bg-canvas px-2.5 font-mono-code text-xs text-primary placeholder:text-muted focus:border-strong"
            />
            <Button type="submit" size="sm" variant="outline" disabled={!newModelSlug.trim()}>
              <Plus className="size-3.5" aria-hidden="true" />
              {t("providersAddModel")}
            </Button>
          </form>
        </div>
      </SettingsRow>
    </SettingsSection>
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

  return (
    <div className="space-y-6">
      <SettingsSection id="settings-providers-defaults" title={t("providersDefaultsGroup")}>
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
      </SettingsSection>

      <div className="space-y-4">
        <div className="px-1">
          <h2 className="text-section font-semibold text-primary">
            {t("providersInstancesGroup")}
          </h2>
          <p className="mt-0.5 text-xs text-secondary">{t("providersInstancesDesc")}</p>
        </div>
        {state.instances.map((instance) => (
          <ProviderInstanceCard
            key={instance.instanceId}
            instance={instance}
            onToggleEnabled={(enabled) => onToggleProviderEnabled(instance.instanceId, enabled)}
            onCommitField={(field, value) =>
              onCommitProviderField(instance.instanceId, field, value)
            }
            onAddCustomModel={(slug) => onAddCustomModel(instance.instanceId, slug)}
            onRemoveCustomModel={(slug) => onRemoveCustomModel(instance.instanceId, slug)}
          />
        ))}
      </div>
    </div>
  );
}
