import { dialog, ipcMain, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";
import { isAbsolute } from "node:path";
import { windowActions, type WindowAction } from "../src/lib/desktop.ts";
import type { Connection } from "./host.mts";
import { trustedPage } from "./protocol.mts";

export function installBridge(window: BrowserWindow, current: () => Connection | undefined,
  act: (action: WindowAction) => void, ready: (zh: boolean) => void) {
  function trusted(event: IpcMainEvent | IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    return !window.isDestroyed() && event.sender === window.webContents && frame === window.webContents.mainFrame && trustedPage(frame.url);
  }
  ipcMain.on("desktop:ready", (event, locale) => {
    if (trusted(event) && (locale === "zh-Hans" || locale === "en")) ready(locale === "zh-Hans");
  });
  ipcMain.on("desktop:act", (event, action) => {
    if (trusted(event) && typeof action === "string" && Object.hasOwn(windowActions, action)) act(action as WindowAction);
  });
  ipcMain.handle("desktop:choose-directory", async event => {
    if (!trusted(event)) return null;
    const result = await dialog.showOpenDialog(window, { properties: ["openDirectory"] });
    return !result.canceled && trusted(event) ? result.filePaths[0] ?? null : null;
  });
  ipcMain.handle("desktop:open-external", async (event, href) => {
    if (!trusted(event) || typeof href !== "string" || href.length > 8192) return;
    const url = URL.parse(href);
    if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return;
    await shell.openExternal(url.href);
  });
  ipcMain.handle("desktop:reveal", async (event, thread, path) => {
    const host = current();
    if (!trusted(event) || !host || typeof thread !== "string" || !thread || thread.length > 256 ||
        typeof path !== "string" || !path || path.includes("\0") || path.length > 4096) return;
    const url = host.url + "/api/threads/" + encodeURIComponent(thread) + "/workspace-file?" + new URLSearchParams({ path });
    const response = await fetch(url, { method: "HEAD", headers: { authorization: host.authorization, "x-workloom-reveal": "1" },
      redirect: "error", signal: host.signal });
    const file = decodeURIComponent(response.headers.get("x-workloom-file") ?? "");
    if (!trusted(event) || host.signal.aborted) return;
    if (response.ok && isAbsolute(file)) shell.showItemInFolder(file);
    else await dialog.showMessageBox(window, { message: "Workloom", detail: "File unavailable / 文件已移动或不在当前工作区内" });
  });
}
