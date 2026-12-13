import { screen, type BrowserWindow, type Rectangle } from "electron";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function visible(bounds: Rectangle) {
  const area = screen.getDisplayMatching(bounds).workArea;
  const width = Math.min(area.width, Math.max(400, bounds.width));
  const height = Math.min(area.height, Math.max(480, bounds.height));
  return {
    x: Math.max(area.x, Math.min(area.x + area.width - width, bounds.x)),
    y: Math.max(area.y, Math.min(area.y + area.height - height, bounds.y)),
    width, height,
  };
}

export function windowPlacement(profile: string) {
  const file = join(profile, "window.json");
  function read() {
    try {
      const saved = JSON.parse(readFileSync(file, "utf8"));
      if (saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger))
        return { bounds: visible(saved), maximized: saved.maximized === true };
    } catch (cause) {
      if (!(cause instanceof Error && "code" in cause && cause.code === "ENOENT")) console.warn("Cannot restore window placement");
    }
    const { workArea } = screen.getPrimaryDisplay();
    return { bounds: { width: Math.min(workArea.width, 1320), height: Math.min(workArea.height, 880) }, maximized: false };
  }
  const { bounds, maximized } = read();
  function track(window: BrowserWindow) {
    if (maximized) window.maximize();
    function save() {
      const state = { ...window.getNormalBounds(), maximized: window.isMaximized() };
      try {
        writeFileSync(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
        renameSync(file + ".tmp", file);
      } catch { console.warn("Cannot save window placement"); }
    }
    function reposition() {
      if (!window.isMaximized() && !window.isFullScreen()) window.setBounds(visible(window.getNormalBounds()));
    }
    screen.on("display-removed", reposition);
    screen.on("display-metrics-changed", reposition);
    window.on("close", save);
    window.once("closed", () => {
      screen.off("display-removed", reposition);
      screen.off("display-metrics-changed", reposition);
    });
  }
  return { bounds, track };
}
