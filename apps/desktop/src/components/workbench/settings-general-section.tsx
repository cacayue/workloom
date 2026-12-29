import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsRow,
  SettingsSection,
  SettingsSegmentedRow,
  SettingsSelectRow,
  SettingsSwitchRow,
} from "@/components/ui/settings-primitives";
import { Button } from "@/components/ui/button";
import { isPreference } from "@/i18n/locale";
import {
  DEFAULT_GENERAL_SETTINGS,
  type GeneralSettingsEnvLocks,
  type GeneralSettingsState,
  type SettingsFollowUpBehavior,
  type SettingsTheme,
  type SidebarProjectSort,
} from "./settings-types";

export interface SettingsGeneralSectionProps {
  readonly pending?: boolean | undefined;
  readonly values: GeneralSettingsState;
  readonly defaults?: GeneralSettingsState | undefined;
  readonly envLocks?: GeneralSettingsEnvLocks | undefined;
  readonly onChange: <K extends keyof GeneralSettingsState>(key: K, value: GeneralSettingsState[K]) => void;
  readonly onResetField: (key: keyof GeneralSettingsState) => void;
}

export function SettingsGeneralSection({
  pending,
  values,
  defaults = DEFAULT_GENERAL_SETTINGS,
  envLocks,
  onChange,
  onResetField,
}: SettingsGeneralSectionProps) {
  const { t } = useTranslation(["settings", "workbench"]);

  const info = import.meta.env.WORKLOOM_BUILD;
  const [copyLabel, setCopyLabel] = useState<"copyVersion" | "versionCopied" | "versionFailed">("copyVersion");
  async function copyVersion() {
    try {
      await navigator.clipboard.writeText(`Workloom ${info.version} · ${info.milestone} · ${info.stage} · ${info.commit}`);
      setCopyLabel("versionCopied");
    } catch {
      setCopyLabel("versionFailed");
    }
  }

  const languageChange = useRef(false);
  useLayoutEffect(() => {
    if (!languageChange.current || pending) return;
    languageChange.current = false;
    if (document.activeElement === document.body) {
      document.getElementById("settings-ui-language")?.focus();
    }
  }, [pending, values.localePreference]);

  return (
    <div className="space-y-6">
      <SettingsSection id="settings-general-appearance" title={t("generalAppearanceGroup")}>
        <SettingsSelectRow
          id="settings-row-language"
          controlId="settings-ui-language"
          title={t("language")}
          value={values.localePreference}
          onValueChange={(next) => {
            if (!isPreference(next) || next === values.localePreference) return;
            languageChange.current = true;
            onChange("localePreference", next);
          }}
          options={[
            { value: "system", label: "跟随系统 / Follow system", preserveI18n: true },
            { value: "zh-Hans", label: "简体中文", lang: "zh-Hans", preserveI18n: true },
            { value: "en", label: "English", lang: "en", preserveI18n: true },
          ]}
          isModified={values.localePreference !== defaults.localePreference}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("localePreference")}
          envLocked={envLocks?.localePreference}
        />

        <SettingsSegmentedRow<SettingsTheme>
          id="settings-row-theme"
          title={t("theme")}
          value={values.theme}
          onValueChange={(option) => onChange("theme", option)}
          layoutId="settings-general-theme"
          options={[
            { value: "dark", label: "Loom Obsidian" },
            { value: "light", label: "Loom Vellum" },
          ]}
          isModified={values.theme !== defaults.theme}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("theme")}
          envLocked={envLocks?.theme}
        />
      </SettingsSection>

      <SettingsSection id="settings-general-conversation" title={t("generalConversationGroup")}>
        <SettingsSegmentedRow<"free" | "prefer" | "only">
          id="settings-row-crew-routing"
          title={t("crewRoutingTitle")}
          value={values.crewRouting ?? "prefer"}
          onValueChange={(option) => onChange("crewRouting", option)}
          layoutId="settings-general-crew-routing"
          options={[
            { value: "free", label: t("crewRoutingFree") },
            { value: "prefer", label: t("crewRoutingPrefer") },
            { value: "only", label: t("crewRoutingOnly") },
          ]}
          isModified={(values.crewRouting ?? "prefer") !== (defaults.crewRouting ?? "prefer")}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("crewRouting")}
        />
        <SettingsSegmentedRow<SettingsFollowUpBehavior>
          id="settings-row-follow-up"
          title={t("generalFollowUpTitle")}
          value={values.followUpBehavior}
          onValueChange={(option) => onChange("followUpBehavior", option)}
          layoutId="settings-general-follow-up"
          options={[
            { value: "steer", label: t("workbench:steer") },
            { value: "queue", label: t("workbench:queueAction") },
          ]}
          isModified={values.followUpBehavior !== defaults.followUpBehavior}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("followUpBehavior")}
          envLocked={envLocks?.followUpBehavior}
        />

        <SettingsSwitchRow
          id="settings-row-continue-restart"
          title={t("generalContinueRestartTitle")}
          checked={values.continueThreadsAfterRestart}
          onCheckedChange={(checked) => onChange("continueThreadsAfterRestart", checked)}
          isModified={values.continueThreadsAfterRestart !== defaults.continueThreadsAfterRestart}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("continueThreadsAfterRestart")}
          envLocked={envLocks?.continueThreadsAfterRestart}
        />

        <SettingsSwitchRow
          id="settings-row-collapse-replies"
          title={t("generalCollapseRepliesTitle")}
          checked={values.collapseLongResponses}
          onCheckedChange={(checked) => onChange("collapseLongResponses", checked)}
          isModified={values.collapseLongResponses !== defaults.collapseLongResponses}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("collapseLongResponses")}
          envLocked={envLocks?.collapseLongResponses}
        />
      </SettingsSection>

      <SettingsSection id="settings-general-sidebar" title={t("generalSidebarGroup")}>
        <SettingsSelectRow<SidebarProjectSort>
          id="settings-row-project-sort"
          controlId="settings-project-sort"
          title={t("generalProjectSortTitle")}
          value={values.sidebarProjectSort}
          onValueChange={(next) => onChange("sidebarProjectSort", next)}
          options={[
            { value: "pinned-recent", label: t("sortPinnedRecent") },
            { value: "name", label: t("sortNameAsc") },
            { value: "recent", label: t("sortRecent") },
          ]}
          isModified={values.sidebarProjectSort !== defaults.sidebarProjectSort}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("sidebarProjectSort")}
          envLocked={envLocks?.sidebarProjectSort}
        />

        <SettingsSwitchRow
          id="settings-row-group-running"
          title={t("generalGroupRunningTitle")}
          checked={values.sidebarGroupRunning}
          onCheckedChange={(checked) => onChange("sidebarGroupRunning", checked)}
          isModified={values.sidebarGroupRunning !== defaults.sidebarGroupRunning}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("sidebarGroupRunning")}
          envLocked={envLocks?.sidebarGroupRunning}
        />
      </SettingsSection>
      {info && (
        <SettingsSection id="settings-general-about" title={t("aboutProduct")}>
          <SettingsRow
            title={info.version}
            control={<Button size="xs" variant="ghost" onClick={copyVersion} aria-live="polite">{t(copyLabel)}</Button>}
          />
          <SettingsRow title={<a href="https://github.com/cacayue/workloom/releases" target="_blank" rel="noreferrer">{t("checkUpdates")} ↗</a>} />
        </SettingsSection>
      )}
    </div>
  );
}
