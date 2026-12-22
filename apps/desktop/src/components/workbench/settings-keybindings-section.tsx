import { useTranslation } from "react-i18next";
import { Kbd } from "@/components/ui/kbd";
import { SettingsRow, SettingsSection } from "@/components/ui/settings-primitives";

const KEYBINDING_GROUPS = [
  {
    id: "nav",
    titleKey: "keybindingsNavGroup",
    items: [
      { id: "new-thread", titleKey: "kbNewThreadTitle", combos: [["⌘N"], ["Ctrl+N"]] },
      { id: "open-settings", titleKey: "kbOpenSettingsTitle", combos: [["⌘,"], ["Ctrl+,"]] },
    ],
  },
  {
    id: "sidebar",
    titleKey: "keybindingsSidebarGroup",
    items: [
      { id: "toggle-sidebar", titleKey: "kbToggleSidebarTitle", combos: [["⌘B"], ["Ctrl+B"]] },
      { id: "toggle-surface", titleKey: "kbToggleSurfaceTitle", combos: [["⌘\\"], ["Ctrl+\\"]] },
    ],
  },
  {
    id: "chat",
    titleKey: "keybindingsChatGroup",
    items: [
      { id: "find-thread", titleKey: "kbFindThreadTitle", combos: [["⌘F"], ["Ctrl+F"]] },
      { id: "cycle-reasoning", titleKey: "kbCycleReasoningTitle", combos: [["⌘⇧E"], ["Ctrl+Shift+E"]] },
      { id: "quick-option", titleKey: "kbQuickOptionTitle", combos: [["1–9"]] },
      { id: "send-message", titleKey: "kbSendMessageTitle", combos: [["Enter"]] },
      { id: "newline", titleKey: "kbNewline", combos: [["Shift+Enter"]] },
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
  return (combos[navigator.platform.includes("Mac") ? 0 : 1] ?? combos[0])?.join("+") ?? "";
}

export function useShortcutLabels() {
  const { t } = useTranslation("settings");
  return KEYBINDING_GROUPS.flatMap(group => group.items.map(item => t(item.titleKey) + " " + shortcut(item.combos)));
}

export function SettingsKeybindingsSection() {
  const { t } = useTranslation("settings");

  return (
    <div className="space-y-6">
      {KEYBINDING_GROUPS.map((group) => (
        <SettingsSection key={group.id} id={`settings-kb-${group.id}`} title={t(group.titleKey)}>
          {group.items.map((item) => (
            <SettingsRow
              key={item.id}
              id={`settings-kb-row-${item.id}`}
              title={t(item.titleKey)}
              inlineControl
              control={<Kbd>{shortcut(item.combos)}</Kbd>}
            />
          ))}
        </SettingsSection>
      ))}
    </div>
  );
}
