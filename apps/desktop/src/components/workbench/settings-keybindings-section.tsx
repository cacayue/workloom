import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Kbd } from "@/components/ui/kbd";
import { workbenchShortcuts } from "./workbench-shortcuts";

const KEYBINDING_GROUPS = [
  {
    id: "nav",
    titleKey: "keybindingsNavGroup",
    items: [
      { id: "new-thread", titleKey: "kbNewThreadTitle", combo: workbenchShortcuts.newThread },
      { id: "open-settings", titleKey: "kbOpenSettingsTitle", combo: workbenchShortcuts.settings },
    ],
  },
  {
    id: "sidebar",
    titleKey: "keybindingsSidebarGroup",
    items: [
      { id: "toggle-sidebar", titleKey: "kbToggleSidebarTitle", combo: workbenchShortcuts.sidebar },
      { id: "toggle-surface", titleKey: "kbToggleSurfaceTitle", combo: workbenchShortcuts.surface },
    ],
  },
  {
    id: "chat",
    titleKey: "keybindingsChatGroup",
    items: [
      { id: "send-message", titleKey: "kbSendMessageTitle", combo: ["Enter"] },
      { id: "newline", titleKey: "kbNewline", combo: ["Shift", "Enter"] },
      { id: "find-thread", titleKey: "kbFindThreadTitle", combo: workbenchShortcuts.findThread },
      { id: "cycle-reasoning", titleKey: "kbCycleReasoningTitle", combo: workbenchShortcuts.cycleReasoning },
      { id: "quick-option", titleKey: "kbQuickOptionTitle", combo: ["1–9"] },
    ],
  },
  {
    id: "overlay",
    titleKey: "keybindingsOverlayGroup",
    items: [
      { id: "close-overlay", titleKey: "kbCloseOverlayTitle", combo: ["Esc"] },
    ],
  },
] as const;

export function useShortcutLabels() {
  const { t } = useTranslation("settings");
  return KEYBINDING_GROUPS.flatMap(group => group.items.map(item => t(item.titleKey) + " " + item.combo.join("+")));
}

export function SettingsKeybindingsSection() {
  const { t } = useTranslation("settings");

  return (
    <div className="space-y-7">
      {KEYBINDING_GROUPS.map((group) => (
        <section key={group.id} id={`settings-kb-${group.id}`} aria-labelledby={`settings-kb-${group.id}-heading`}>
          <h2
            id={`settings-kb-${group.id}-heading`}
            className="mb-2 text-page-title font-semibold"
          >
            {t(group.titleKey)}
          </h2>
          <dl>
            {group.items.map((item) => {
              const { combo } = item;
              return (
                <div
                  key={item.id}
                  id={`settings-kb-row-${item.id}`}
                  data-slot="settings-row"
                  className="flex min-h-11 items-center justify-between gap-3 py-2"
                >
                  <dt className="text-sm text-primary">{t(item.titleKey)}</dt>
                  <dd className="flex shrink-0 items-center gap-1 text-xs text-muted [&_kbd]:h-7 [&_kbd]:min-w-7 [&_kbd]:border-strong [&_kbd]:px-1.5 [&_kbd]:text-xs [&_kbd]:text-primary">
                    {combo.map((key, index) => (
                      <Fragment key={key}>
                        {index > 0 && <span>+</span>}
                        <Kbd>{key}</Kbd>
                      </Fragment>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
