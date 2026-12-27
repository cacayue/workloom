const mac = navigator.platform.includes("Mac");

// Desktop menu accelerators use Ctrl; the web workspace also accepts Command.
function menuShortcut(key: string) {
  return mac && !window.workloomDesktop ? ["⌘" + key] : ["Ctrl", key];
}

export const workbenchShortcuts = {
  newThread: menuShortcut("N"),
  settings: menuShortcut(","),
  sidebar: menuShortcut("B"),
  surface: menuShortcut("\\"),
  findThread: mac ? ["⌘F"] : ["Ctrl", "F"],
  cycleReasoning: mac ? ["⌘⇧E"] : ["Ctrl", "Shift", "E"],
};
