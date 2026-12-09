import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Kbd } from "@/components/ui/kbd";
import { SettingsRow, SettingsSection } from "@/components/ui/settings-primitives";

const KEYBINDING_GROUPS = [
  {
    id: "nav",
    titleKey: "keybindingsNavGroup",
    items: [
      { id: "new-thread", titleKey: "kbNewThreadTitle", descKey: "kbNewThreadDesc", combos: [["⌘N"], ["Ctrl+N"]] },
      { id: "open-settings", titleKey: "kbOpenSettingsTitle", descKey: "kbOpenSettingsDesc", combos: [["⌘,"], ["Ctrl+,"]] },
      { id: "quick-jump", titleKey: "kbQuickJumpTitle", descKey: "kbQuickJumpDesc", combos: [["⌘K"], ["Ctrl+K"]] },
    ],
  },
  {
    id: "sidebar",
    titleKey: "keybindingsSidebarGroup",
    items: [
      { id: "toggle-sidebar", titleKey: "kbToggleSidebarTitle", descKey: "kbToggleSidebarDesc", combos: [["⌘B"], ["Ctrl+B"]] },
      { id: "toggle-surface", titleKey: "kbToggleSurfaceTitle", descKey: "kbToggleSurfaceDesc", combos: [["⌘\\"], ["Ctrl+\\"]] },
      { id: "toggle-terminal", titleKey: "kbToggleTerminalTitle", descKey: "kbToggleTerminalDesc", combos: [["⌘J"], ["Ctrl+J"]] },
    ],
  },
  {
    id: "chat",
    titleKey: "keybindingsChatGroup",
    items: [
      { id: "find-thread", titleKey: "kbFindThreadTitle", descKey: "kbFindThreadDesc", combos: [["⌘F"], ["Ctrl+F"]] },
      { id: "cycle-reasoning", titleKey: "kbCycleReasoningTitle", descKey: "kbCycleReasoningDesc", combos: [["⌘⇧E"], ["Ctrl+Shift+E"]] },
      { id: "quick-option", titleKey: "kbQuickOptionTitle", descKey: "kbQuickOptionDesc", combos: [["1–9"]] },
      { id: "send-message", titleKey: "kbSendMessageTitle", descKey: "kbSendMessageDesc", combos: [["Enter"], ["⇧Enter"]] },
    ],
  },
  {
    id: "overlay",
    titleKey: "keybindingsOverlayGroup",
    items: [
      { id: "close-overlay", titleKey: "kbCloseOverlayTitle", descKey: "kbCloseOverlayDesc", combos: [["Esc"]] },
    ],
  },
] as const;

function KeyComboList({ combos }: { readonly combos: readonly (readonly string[])[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {combos.map((combo, index) => (
        <Fragment key={combo.join("+")}>
          {index > 0 ? <span className="text-xs text-muted">/</span> : null}
          <span className="inline-flex items-center gap-1">
            {combo.map((key) => (
              <Kbd key={key}>{key}</Kbd>
            ))}
          </span>
        </Fragment>
      ))}
    </div>
  );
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
              description={t(item.descKey)}
              inlineControl
              control={<KeyComboList combos={item.combos} />}
            />
          ))}
        </SettingsSection>
      ))}
    </div>
  );
}
