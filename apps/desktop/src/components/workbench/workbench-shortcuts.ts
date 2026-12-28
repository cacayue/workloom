import { menuKeys, type MenuCommand } from "@/lib/desktop";

const mac = navigator.platform.includes("Mac");

// Desktop menu accelerators use Ctrl; the web workspace also accepts Command.
export function menuAria(command: MenuCommand) {
  const key = menuKeys[command];
  return window.workloomDesktop ? "Control+" + key : "Meta+" + key + " Control+" + key;
}

function menuShortcut(command: MenuCommand) {
  const key = menuKeys[command];
  return mac && !window.workloomDesktop ? ["⌘" + key] : ["Ctrl", key];
}

export const workbenchShortcuts = {
  newThread: menuShortcut("new"),
  settings: menuShortcut("settings"),
  sidebar: menuShortcut("sidebar"),
  surface: menuShortcut("surface"),
  findThread: mac ? ["⌘F"] : ["Ctrl", "F"],
  cycleReasoning: mac ? ["⌘⇧E"] : ["Ctrl", "Shift", "E"],
};
