import { screen, type BrowserWindow, type Rectangle } from "electron";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function minimum(area: Rectangle) {
  return { minWidth: Math.min(400, area.width), minHeight: Math.min(480, area.height) };
}

function visible(bounds: Rectangle, area: Rectangle) {
  const { minWidth, minHeight } = minimum(area);
  const width = Math.min(area.width, Math.max(minWidth, bounds.width));
  const height = Math.min(area.height, Math.max(minHeight, bounds.height));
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
      if (saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isSafeInteger)) {
        const { workArea } = screen.getDisplayMatching(saved);
        return { size: { ...visible(saved, workArea), ...minimum(workArea) }, maximized: saved.maximized === true };
      }
    } catch (cause) {
      if (!(cause instanceof Error && "code" in cause && cause.code === "ENOENT")) console.warn("Cannot restore window placement");
    }
    const { workArea } = screen.getPrimaryDisplay();
    const size = { width: Math.min(workArea.width, 1320), height: Math.min(workArea.height, 880), ...minimum(workArea) };
    return { size, maximized: false };
  }
  const { size, maximized } = read();
  function track(window: BrowserWindow) {
    if (maximized) window.maximize();
    function save() {
      const state = { ...window.getNormalBounds(), maximized: window.isMaximized() };
      try {
        writeFileSync(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
        renameSync(file + ".tmp", file);
      } catch { console.warn("Cannot save window placement"); }
    }
    let displayId = screen.getDisplayMatching(window.getBounds()).id;
    function reposition() {
      const display = screen.getDisplayMatching(window.getBounds());
      displayId = display.id;
      const { minWidth, minHeight } = minimum(display.workArea);
      window.setMinimumSize(minWidth, minHeight);
      if (!window.isMaximized() && !window.isFullScreen()) window.setBounds(visible(window.getNormalBounds(), display.workArea));
    }
    window.on("move", () => {
      if (screen.getDisplayMatching(window.getBounds()).id !== displayId) reposition();
    });
    screen.on("display-removed", reposition);
    screen.on("display-metrics-changed", reposition);
    window.on("close", save);
    window.once("closed", () => {
      screen.off("display-removed", reposition);
      screen.off("display-metrics-changed", reposition);
    });
  }
  return { size, track };
}
