import { app, BrowserWindow, dialog, Menu, protocol, session } from "electron";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { manageHost } from "./host.mts";
import { origin, serve, trustedPage } from "./protocol.mts";

const home = resolve(process.env.WORKLOOM_HOME ?? join(homedir(), app.isPackaged ? ".workloom" : ".workloom-dev"));
const profile = join(home, app.isPackaged ? "desktop" : "desktop-dev");
mkdirSync(profile, { recursive: true, mode: 0o700 });
app.setPath("userData", profile);
app.setPath("sessionData", profile);
protocol.registerSchemesAsPrivileged([{
  scheme: "workloom",
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

function start() {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  const window = new BrowserWindow({
    show: false, width: 1320, height: 880, minWidth: 400, minHeight: 480, title: "Workloom",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => { if (!trustedPage(url)) event.preventDefault(); });
  const restore = () => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };
  app.on("second-instance", restore);
  app.on("activate", restore);
  const zh = app.getLocale().startsWith("zh");
  const host = manageHost({
    home, directory: join(app.isPackaged ? process.resourcesPath : app.getAppPath(), "host"),
    connected() {
      if (window.isDestroyed()) return;
      window.webContents.once("did-finish-load", () => window.setEnabled(true));
      if (window.webContents.getURL()) window.reload();
      else {
        window.once("ready-to-show", restore);
        void window.loadURL(origin + "/");
      }
    },
    disconnected() {
      if (!window.isDestroyed()) window.setEnabled(false);
    },
    async askRetry(detail) {
      const { response } = await dialog.showMessageBox({
        type: "error", title: "Workloom", message: zh ? "无法连接本地服务" : "Cannot connect to the local Host",
        detail, buttons: zh ? ["重试", "退出"] : ["Retry", "Quit"], defaultId: 0, cancelId: 1,
      });
      if (response === 1) app.quit();
      return response === 0;
    },
  });
  serve(join(app.getAppPath(), "renderer"), host.current);
  let stopping = false;
  app.on("before-quit", event => {
    if (stopping) return;
    event.preventDefault();
    stopping = true;
    void host.stop().finally(() => app.quit());
  });
  process.once("SIGTERM", () => app.quit());
  process.once("SIGINT", () => app.quit());
}

if (!app.requestSingleInstanceLock()) app.quit();
else void app.whenReady().then(start).catch(error => {
  dialog.showErrorBox("Workloom", error instanceof Error ? error.message : "Startup failed");
  app.quit();
});
