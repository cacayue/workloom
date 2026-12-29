import { menuCommandForKey, menuKeys, type MenuCommand } from "@/lib/desktop";

const mac = navigator.platform.includes("Mac");

const desktop = !!window.workloomDesktop;
const commandKey = mac && !desktop;

// Browsers reserve Ctrl/Command+N for a new window.
function needsAlt(command: MenuCommand) {
  return !desktop && command === "new";
}

export function matchMenuShortcut(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing || event.getModifierState("AltGraph")) return;
  // Option+N can report a dead key on macOS.
  const key = commandKey && event.altKey && event.code === "Key" + menuKeys.new ? menuKeys.new : event.key;
  const command = menuCommandForKey(key, event.code);
  if (!command || event.altKey !== needsAlt(command)) return;
  if (desktop || needsAlt(command)) {
    if (commandKey ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) return command;
  } else if (event.ctrlKey || event.metaKey) return command;
}

export function menuAria(command: MenuCommand) {
  const key = menuKeys[command];
  if (needsAlt(command)) return (commandKey ? "Meta" : "Control") + "+Alt+" + key;
  return desktop ? "Control+" + key : "Meta+" + key + " Control+" + key;
}

function menuShortcut(command: MenuCommand) {
  const key = menuKeys[command];
  if (commandKey) return [(needsAlt(command) ? "⌘⌥" : "⌘") + key];
  return needsAlt(command) ? ["Ctrl", "Alt", key] : ["Ctrl", key];
}

export const workbenchShortcuts = {
  newThread: menuShortcut("new"),
  settings: menuShortcut("settings"),
  sidebar: menuShortcut("sidebar"),
  surface: menuShortcut("surface"),
  findThread: mac ? ["⌘F"] : ["Ctrl", "F"],
  cycleReasoning: mac ? ["⌘⇧E"] : ["Ctrl", "Shift", "E"],
};
