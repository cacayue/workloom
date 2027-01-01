import { app, dialog, ipcMain, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, type OpenDialogOptions } from "electron";
import { SESSION_DIAGNOSTIC_MAX_EVENT_BYTES, sessionDiagnosticPointSchema } from "@workloom/contracts";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { windowActions, type DesktopDiagnosticMode, type DesktopDiagnosticPoint, type WindowAction } from "../src/lib/desktop.ts";
import type { Connection } from "./host.mts";
import { trustedPage } from "./protocol.mts";

const diagnosticIpcSchema = z.strictObject({
  mode: z.enum(["observe", "fault", "finish", "persist"]).default("observe"),
  point: sessionDiagnosticPointSchema,
  threadId: z.string().min(1).max(512),
});

export function installBridge(window: BrowserWindow, current: () => Connection | undefined,
  act: (action: WindowAction) => void, ready: (zh: boolean) => void,
  recordDiagnostic?: (point: DesktopDiagnosticPoint, mode: DesktopDiagnosticMode, threadId: string) => void) {
  function trusted(event: IpcMainEvent | IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    return !window.isDestroyed() && event.sender === window.webContents && frame === window.webContents.mainFrame && trustedPage(frame.url);
  }
  ipcMain.on("desktop:flush-drafts", event => {
    if (trusted(event)) event.sender.session.flushStorageData();
  });
  ipcMain.on("desktop:ready", (event, locale) => {
    if (!trusted(event) || (locale !== "zh-Hans" && locale !== "en")) return;
    ready(locale === "zh-Hans");
  });
  ipcMain.on("desktop:act", (event, action) => {
    if (trusted(event) && typeof action === "string" && Object.hasOwn(windowActions, action)) act(action as WindowAction);
  });
  ipcMain.on("desktop:diagnostic", (event, payload) => {
    if (!recordDiagnostic || !trusted(event) || !payload || typeof payload !== "object") return;
    try {
      const encoded = JSON.stringify(payload);
      if (!encoded || Buffer.byteLength(encoded) > SESSION_DIAGNOSTIC_MAX_EVENT_BYTES) return;
      const parsed = diagnosticIpcSchema.safeParse(payload);
      if (!parsed.success || parsed.data.point.source !== "desktop" || !("streamId" in parsed.data.point)) return;
      recordDiagnostic(parsed.data.point, parsed.data.mode, parsed.data.threadId);
    } catch {
      // Never let malformed diagnostic IPC affect business paths.
    }
  });
  let choosingDirectory = false;
  ipcMain.handle("desktop:choose-directory", async event => {
    if (!trusted(event) || choosingDirectory) return null;
    // GNOME Wayland can terminate Electron during parent surface export, before the promise settles.
    const ozone = app.commandLine.getSwitchValue("ozone-platform");
    const wayland = process.platform === "linux" && (ozone === "wayland" || (ozone !== "x11" && !!process.env.WAYLAND_DISPLAY));
    const options: OpenDialogOptions = { properties: ["openDirectory"] };
    choosingDirectory = true;
    try {
      const result = await (wayland ? dialog.showOpenDialog(options) : dialog.showOpenDialog(window, options));
      return !result.canceled && trusted(event) ? result.filePaths[0] ?? null : null;
    } finally {
      choosingDirectory = false;
    }
  });
  ipcMain.handle("desktop:open-external", async (event, href) => {
    if (!trusted(event)) return;
    if (typeof href !== "string" || href.length > 8192) throw new Error("Invalid link");
    const url = URL.parse(href);
    if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid link");
    await shell.openExternal(url.href);
  });
  ipcMain.handle("desktop:reveal", async (event, thread, path) => {
    const host = current();
    if (!trusted(event)) return;
    if (!host || typeof thread !== "string" || !thread || thread.length > 256 ||
        typeof path !== "string" || !path || path.includes("\0") || path.length > 4096) throw new Error("File unavailable");
    const url = host.url + "/api/threads/" + encodeURIComponent(thread) + "/workspace-file?" + new URLSearchParams({ path });
    try {
      const response = await fetch(url, { method: "HEAD", headers: { authorization: host.authorization, "x-workloom-reveal": "1" },
        redirect: "error", signal: host.signal });
      const file = decodeURIComponent(response.headers.get("x-workloom-file") ?? "");
      if (!trusted(event) || host.signal.aborted) return;
      if (response.ok && isAbsolute(file)) {
        shell.showItemInFolder(file);
        return;
      }
    } catch {
      if (!trusted(event) || host.signal.aborted) return;
    }
    throw new Error("File unavailable");
  });
}
