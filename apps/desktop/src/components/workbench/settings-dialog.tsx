import { useTranslation } from "react-i18next";
import { isPreference } from "@/i18n/locale";
import { toggleFollowUp, useDraftStore } from "@/features/thread/draft-store";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Kbd } from "../ui/kbd";
import { HostOverview } from "./host-overview";
export function SettingsDialog() {
  const { t, i18n } = useTranslation(["settings", "workbench"]);
  const preference = useUiStore(s => s.localePreference);
  const settingsOpen = useUiStore((s) => s.settingsOpen);
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen);
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const followUpBehavior = useDraftStore((s) => s.followUpBehavior);
  return (
    <Dialog
      title={t("title")}
      closeLabel={t("close")}
      description={t("description")}
      open={settingsOpen}
      onOpenChange={setSettingsOpen}
    >
      <section className="space-y-2">
        <label htmlFor="ui-language" className="block text-sm font-semibold">{t("language")}</label>
        <select id="ui-language" className="rounded border bg-surface px-2 py-1" value={preference}
          onChange={event => {
            const value = event.currentTarget.value;
            if (isPreference(value)) useUiStore.setState({ localePreference: value });
          }}>
          <option data-i18n-preserve value="system">跟随系统 / Follow system</option>
          <option data-i18n-preserve value="zh-Hans" lang="zh-Hans">简体中文</option>
          <option data-i18n-preserve value="en" lang="en">English</option>
        </select>
        {preference === "system" && <p className="text-xs text-secondary">{t("currentLanguage", { language: i18n.language === "en" ? "English" : "简体中文" })}</p>}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-semibold">{t("theme")}</h3>
        <div className="flex gap-2">
          {(["dark", "light"] as const).map((t) => (
            <Button key={t} variant={theme === t ? "ink" : "outline"} aria-pressed={theme === t} onClick={() => setTheme(t)}>
              {t === "dark" ? "Orca Dark" : "T3 Light"}
            </Button>
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 text-sm font-semibold">{t("workbench:followUpMode")}</h3>
        <div className="flex gap-2">
          {(["steer", "queue"] as const).map(option => (
            <Button
              key={option}
              variant={followUpBehavior === option ? "ink" : "outline"}
              aria-pressed={followUpBehavior === option}
              onClick={() => { if (followUpBehavior !== option) toggleFollowUp(); }}
            >
              {t(option === "steer" ? "workbench:steer" : "workbench:queueAction")}
            </Button>
          ))}
        </div>
      </section>
      <HostOverview />
      <section className="space-y-2 text-xs text-secondary">
        <h3 className="font-semibold">{t("shortcuts")}</h3>
        <p>{t("workbench:sidebar")}　<Kbd>⌘B</Kbd> / <Kbd>Ctrl+B</Kbd></p>
        <p>{t("workbench:newThread")}　<Kbd>⌘N</Kbd> / <Kbd>Ctrl+N</Kbd></p>
        <p>
          {t("workbench:surface")}　<Kbd>⌘\</Kbd> / <Kbd>Ctrl+\</Kbd>
        </p>
        <p>
          {t("closeDialog")}　<Kbd>Esc</Kbd>
        </p>
      </section>
    </Dialog>
  );
}
