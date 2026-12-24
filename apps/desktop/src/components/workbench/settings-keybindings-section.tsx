import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Kbd } from "@/components/ui/kbd";

const KEYBINDING_GROUPS = [
  {
    id: "nav",
    titleKey: "keybindingsNavGroup",
    items: [
      { id: "new-thread", titleKey: "kbNewThreadTitle", combos: [["⌘N"], ["Ctrl", "N"]] },
      { id: "open-settings", titleKey: "kbOpenSettingsTitle", combos: [["⌘,"], ["Ctrl", ","]] },
    ],
  },
  {
    id: "sidebar",
    titleKey: "keybindingsSidebarGroup",
    items: [
      { id: "toggle-sidebar", titleKey: "kbToggleSidebarTitle", combos: [["⌘B"], ["Ctrl", "B"]] },
      { id: "toggle-surface", titleKey: "kbToggleSurfaceTitle", combos: [["⌘\\"], ["Ctrl", "\\"]] },
    ],
  },
  {
    id: "chat",
    titleKey: "keybindingsChatGroup",
    items: [
      { id: "send-message", titleKey: "kbSendMessageTitle", combos: [["Enter"]] },
      { id: "newline", titleKey: "kbNewline", combos: [["Shift", "Enter"]] },
      { id: "find-thread", titleKey: "kbFindThreadTitle", combos: [["⌘F"], ["Ctrl", "F"]] },
      { id: "cycle-reasoning", titleKey: "kbCycleReasoningTitle", combos: [["⌘⇧E"], ["Ctrl", "Shift", "E"]] },
      { id: "quick-option", titleKey: "kbQuickOptionTitle", combos: [["1–9"]] },
    ],
  },
  {
    id: "overlay",
    titleKey: "keybindingsOverlayGroup",
    items: [
      { id: "close-overlay", titleKey: "kbCloseOverlayTitle", combos: [["Esc"]] },
    ],
  },
] as const;

function shortcut(combos: readonly (readonly string[])[]) {
  return combos[navigator.platform.includes("Mac") ? 0 : 1] ?? combos[0] ?? [];
}

export function useShortcutLabels() {
  const { t } = useTranslation("settings");
  return KEYBINDING_GROUPS.flatMap(group => group.items.map(item => t(item.titleKey) + " " + shortcut(item.combos).join("+")));
}

export function SettingsKeybindingsSection() {
  const { t } = useTranslation("settings");

  return (
    <div className="space-y-5">
      {KEYBINDING_GROUPS.map((group) => (
        <section key={group.id} id={`settings-kb-${group.id}`} aria-labelledby={`settings-kb-${group.id}-heading`}>
          <h2
            id={`settings-kb-${group.id}-heading`}
            className="mb-1 flex items-center gap-3 text-xs font-medium text-secondary after:h-px after:flex-1 after:bg-hairline"
          >
            {t(group.titleKey)}
          </h2>
          <dl>
            {group.items.map((item) => {
              const combo = shortcut(item.combos);
              return (
                <div
                  key={item.id}
                  id={`settings-kb-row-${item.id}`}
                  data-slot="settings-row"
                  className="flex min-h-10 items-center justify-between gap-3 py-2"
                >
                  <dt className="text-sm text-primary">{t(item.titleKey)}</dt>
                  <dd className="flex shrink-0 items-center gap-1 text-xs text-muted [&_kbd]:h-6 [&_kbd]:min-w-6 [&_kbd]:border-strong [&_kbd]:px-1.5 [&_kbd]:text-xs [&_kbd]:text-primary">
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
