import { useTranslation } from "react-i18next";
import {
  SettingsSection,
  SettingsSegmentedRow,
  SettingsSelectRow,
  SettingsSwitchRow,
} from "@/components/ui/settings-primitives";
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
  readonly values: GeneralSettingsState;
  readonly defaults?: GeneralSettingsState | undefined;
  readonly envLocks?: GeneralSettingsEnvLocks | undefined;
  readonly onChange: <K extends keyof GeneralSettingsState>(key: K, value: GeneralSettingsState[K]) => void;
  readonly onResetField: (key: keyof GeneralSettingsState) => void;
}

export function SettingsGeneralSection({
  values,
  defaults = DEFAULT_GENERAL_SETTINGS,
  envLocks,
  onChange,
  onResetField,
}: SettingsGeneralSectionProps) {
  const { t, i18n } = useTranslation(["settings", "workbench"]);
  const resolvedLanguage = i18n.language === "en" ? "English" : "简体中文";

  return (
    <div className="space-y-6">
      <SettingsSection id="settings-general-appearance" title={t("generalAppearanceGroup")}>
        <SettingsSelectRow
          id="settings-row-language"
          controlId="settings-ui-language"
          title={t("language")}
          description={t("generalLanguageDesc")}
          status={
            values.localePreference === "system" ? t("currentLanguage", { language: resolvedLanguage }) : undefined
          }
          value={values.localePreference}
          onValueChange={(next) => {
            if (isPreference(next)) onChange("localePreference", next);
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
          description={t("generalThemeDesc")}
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
        <SettingsSegmentedRow<SettingsFollowUpBehavior>
          id="settings-row-follow-up"
          title={t("generalFollowUpTitle")}
          description={t("generalFollowUpDesc")}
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
          description={t("generalContinueRestartDesc")}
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
          description={t("generalCollapseRepliesDesc")}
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
          description={t("generalProjectSortDesc")}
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
          description={t("generalGroupRunningDesc")}
          checked={values.sidebarGroupRunning}
          onCheckedChange={(checked) => onChange("sidebarGroupRunning", checked)}
          isModified={values.sidebarGroupRunning !== defaults.sidebarGroupRunning}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("sidebarGroupRunning")}
          envLocked={envLocks?.sidebarGroupRunning}
        />
      </SettingsSection>
    </div>
  );
}
