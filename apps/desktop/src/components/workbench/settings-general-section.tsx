import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSection, SettingsSwitchRow } from "@/components/ui/settings-primitives";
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

const selectClassName =
  "h-8 w-full min-w-[180px] rounded-md border border-hairline bg-canvas px-2.5 text-xs text-primary focus:border-strong";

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
        <SettingsRow
          id="settings-row-language"
          title={t("language")}
          titleFor="settings-ui-language"
          description={t("generalLanguageDesc")}
          status={
            values.localePreference === "system" ? t("currentLanguage", { language: resolvedLanguage }) : undefined
          }
          isModified={values.localePreference !== defaults.localePreference}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("localePreference")}
          envLocked={envLocks?.localePreference}
          control={
            <select
              id="settings-ui-language"
              className={selectClassName}
              value={values.localePreference}
              onChange={(event) => {
                const next = event.currentTarget.value;
                if (isPreference(next)) onChange("localePreference", next);
              }}
            >
              <option data-i18n-preserve value="system">跟随系统 / Follow system</option>
              <option data-i18n-preserve value="zh-Hans" lang="zh-Hans">简体中文</option>
              <option data-i18n-preserve value="en" lang="en">English</option>
            </select>
          }
        />

        <SettingsRow
          id="settings-row-theme"
          title={t("theme")}
          description={t("generalThemeDesc")}
          isModified={values.theme !== defaults.theme}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("theme")}
          envLocked={envLocks?.theme}
          control={
            <fieldset className="flex flex-wrap gap-1.5 border-0 p-0" aria-label={t("theme")}>
              {(["dark", "light"] as const satisfies readonly SettingsTheme[]).map((option) => (
                <Button
                  key={option}
                  size="sm"
                  variant={values.theme === option ? "ink" : "outline"}
                  aria-pressed={values.theme === option}
                  onClick={() => onChange("theme", option)}
                >
                  {option === "dark" ? "Orca Dark" : "T3 Light"}
                </Button>
              ))}
            </fieldset>
          }
        />
      </SettingsSection>

      <SettingsSection id="settings-general-conversation" title={t("generalConversationGroup")}>
        <SettingsRow
          id="settings-row-follow-up"
          title={t("generalFollowUpTitle")}
          description={t("generalFollowUpDesc")}
          isModified={values.followUpBehavior !== defaults.followUpBehavior}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("followUpBehavior")}
          envLocked={envLocks?.followUpBehavior}
          control={
            <fieldset className="flex flex-wrap gap-1.5 border-0 p-0" aria-label={t("generalFollowUpTitle")}>
              {(["steer", "queue"] as const satisfies readonly SettingsFollowUpBehavior[]).map((option) => (
                <Button
                  key={option}
                  size="sm"
                  variant={values.followUpBehavior === option ? "ink" : "outline"}
                  aria-pressed={values.followUpBehavior === option}
                  onClick={() => onChange("followUpBehavior", option)}
                >
                  {t(option === "steer" ? "workbench:steer" : "workbench:queueAction")}
                </Button>
              ))}
            </fieldset>
          }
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
        <SettingsRow
          id="settings-row-project-sort"
          title={t("generalProjectSortTitle")}
          titleFor="settings-project-sort"
          description={t("generalProjectSortDesc")}
          isModified={values.sidebarProjectSort !== defaults.sidebarProjectSort}
          resetLabel={t("resetRow")}
          onReset={() => onResetField("sidebarProjectSort")}
          envLocked={envLocks?.sidebarProjectSort}
          control={
            <select
              id="settings-project-sort"
              className={selectClassName}
              value={values.sidebarProjectSort}
              onChange={(event) => onChange("sidebarProjectSort", event.currentTarget.value as SidebarProjectSort)}
            >
              <option value="pinned-recent">{t("sortPinnedRecent")}</option>
              <option value="name">{t("sortNameAsc")}</option>
              <option value="manual">{t("sortManual")}</option>
            </select>
          }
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
