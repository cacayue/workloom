import { contextBridge, ipcRenderer } from "electron";
import type { DesktopBridge, DesktopCommand, WindowState } from "../src/lib/desktop.ts";

function subscribe<T>(channel: string, listener: (value: T) => void) {
  const receive = (_event: Electron.IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, receive);
  return () => { ipcRenderer.removeListener(channel, receive); };
}

if (process.isMainFrame && location.origin === "workloom://app" && location.pathname === "/") {
  const bridge: DesktopBridge = {
    measurements: process.argv.includes("--a2-measurements"),
    flushDrafts: () => ipcRenderer.send("desktop:flush-drafts"),
    chooseDirectory: () => ipcRenderer.invoke("desktop:choose-directory"),
    openHtml: (id, path) => ipcRenderer.invoke("desktop:open-html", id, path),
    revealFile: (id, path) => ipcRenderer.invoke("desktop:reveal", id, path),
    openExternal: url => ipcRenderer.invoke("desktop:open-external", url),
    act: action => ipcRenderer.send("desktop:act", action),
    ...(process.argv.includes("--session-diagnostics") && { recordDiagnostic: (point, mode, threadId) => {
      try { ipcRenderer.send("desktop:diagnostic", { point, mode, threadId }); } catch { /* best effort */ }
    } }),
    onMenu: listener => subscribe<DesktopCommand>("desktop:menu", listener),
    onState: listener => {
      const unsubscribe = subscribe<WindowState>("desktop:state", listener);
      const request = () => ipcRenderer.send("desktop:ready", document.documentElement.lang);
      const observer = new MutationObserver(request);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      request();
      return () => { observer.disconnect(); unsubscribe(); };
    },
  };
  contextBridge.exposeInMainWorld("workloomDesktop", bridge);
}
