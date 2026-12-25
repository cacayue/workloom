import { app, BrowserWindow, dialog, protocol, session } from "electron";
import { mkdirSync, realpathSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { WindowAction, WindowState } from "../src/lib/desktop.ts";
import { installBridge } from "./bridge.mts";
import { windowPlacement } from "./geometry.mts";
import { manageHost } from "./host.mts";
import { nativeMenus } from "./menus.mts";
import { origin, serve, trustedPage } from "./protocol.mts";
import { observeTasks } from "./tasks.mts";

const home = resolve(process.env.WORKLOOM_HOME ?? join(homedir(), app.isPackaged ? ".workloom" : ".workloom-dev"));
const measure = app.isPackaged && app.getVersion() === "1.10.0-a2.2" && process.argv.includes("--a2-measurements");
if (measure) {
  if (home !== join(homedir(), ".workloom-a2-455") || process.env.WORKLOOM_STATE_DIR !== undefined || process.env.WORKLOOM_SETTINGS_PATH !== undefined)
    throw new Error("A2 measurements require a dedicated WORKLOOM_HOME=~/.workloom-a2-455 without overrides");
  for (const path of [home, join(home, "state"), join(home, "measurements")]) {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    const stat = lstatSync(path);
    if (!stat.isDirectory() || realpathSync(path) !== path || stat.uid !== process.getuid!() || (stat.mode & 0o077))
      throw new Error("A2 requires private directories");
  }
}
const profile = join(home, app.isPackaged ? "desktop" : "desktop-dev");
app.enableSandbox();
mkdirSync(profile, { recursive: true, mode: 0o700 });
app.setPath("userData", profile);
app.setPath("sessionData", profile);
protocol.registerSchemesAsPrivileged([{
  scheme: "workloom",
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

function start() {
  const icon = join(app.getAppPath(), "workloom.png");
  const placement = windowPlacement(profile);
  const window = new BrowserWindow({
    ...placement.bounds, show: false, frame: false, autoHideMenuBar: true, icon, minWidth: 400, minHeight: 480, title: "Workloom",
    webPreferences: { additionalArguments: measure ? ["--a2-measurements"] : [], sandbox: true, contextIsolation: true, nodeIntegration: false, preload: join(app.getAppPath(), "preload.cjs") },
  });
  placement.track(window);
  session.defaultSession.setPermissionRequestHandler((contents, permission, respond, details) =>
    respond(contents === window.webContents && details.isMainFrame && trustedPage(contents.getURL()) && permission === "clipboard-sanitized-write"));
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
  let zh = app.getLocale().startsWith("zh");
  let stopping = false;
  let released = false;
  let ready = false;
  let connectedOnce = false;
  let monitor: AbortController | undefined;
  const state: WindowState = { maximized: window.isMaximized(), tray: false, running: "connecting", confirming: false };
  const menus = nativeMenus(window, icon, restore, requestQuit);
  menus.language(zh);
  function sync(changes: Partial<WindowState>) {
    if (stopping || window.isDestroyed()) return;
    Object.assign(state, changes);
    menus.sync(state.running);
    if (ready && trustedPage(window.webContents.getURL())) window.webContents.send("desktop:state", state);
  }
  function watch() {
    monitor?.abort();
    const connection = host.current();
    if (!connection) return;
    monitor = new AbortController();
    const signal = AbortSignal.any([connection.signal, monitor.signal]);
    void observeTasks(connection, signal, (running, finished) => {
      sync({ running });
      if (finished) menus.notify(finished);
    }).catch(() => {
      if (signal.aborted) return;
      sync({ running: "offline" });
      setTimeout(() => { if (!signal.aborted) watch(); }, 2500);
    });
  }
  const host = manageHost({
    home, measure, directory: join(app.isPackaged ? process.resourcesPath : app.getAppPath(), "host"),
    connected() {
      if (window.isDestroyed()) return;
      watch();
      // A replacement Host needs a fresh renderer view; first connection preserves the local draft and focus.
      if (connectedOnce && window.webContents.getURL()) window.reload();
      connectedOnce = true;
    },
    disconnected() {
      if (connectedOnce) sync({ running: "offline" });
    },
    missingGit() {
      void dialog.showMessageBox({
        type: "warning", title: "Workloom", message: zh ? "找不到 Git" : "Git not found",
        detail: zh ? "请安装 Git 或把它加入登录环境的 PATH，再重启 Workloom。"
          : "Install Git or add it to your login PATH and restart Workloom.",
      });
    },
    async askRetry(detail) {
      if (detail === "HOST_BUSY") detail = zh ? "此数据目录已被占用或无法确认写入者。请先退出使用它的 Web Host 或桌面应用，再重试。"
        : "Cannot acquire the data directory. Quit any Web Host or desktop app using it, then retry.";
      const { response } = await dialog.showMessageBox({
        type: "error", title: "Workloom", message: zh ? "无法连接本地服务" : "Cannot connect to the local Host",
        detail, buttons: zh ? ["重试", "退出"] : ["Retry", "Quit"], defaultId: 0, cancelId: 1,
      });
      if (response === 1) finish();
      return response === 0;
    },
  });
  serve(join(app.getAppPath(), "renderer"), host.current, host.initial);
  window.once("ready-to-show", restore);
  void window.loadURL(origin + "/");
  function finish() {
    if (stopping) return;
    stopping = true;
    menus.dispose();
    void host.stop().finally(() => { released = true; app.quit(); });
  }
  function requestQuit() {
    if (stopping) return;
    if (state.running === 0 || !window.webContents.getURL()) return finish();
    restore();
    sync({ confirming: true });
  }
  function act(action: WindowAction) {
    if (stopping) return;
    switch (action) {
      case "minimize": window.minimize(); break;
      case "maximize": if (window.isMaximized()) window.unmaximize(); else window.maximize(); break;
      case "close": window.close(); break;
      case "quit": requestQuit(); break;
      case "cancel": sync({ confirming: false }); break;
      case "confirm": if (state.confirming) finish(); break;
      case "retry": if (state.running === "offline") watch(); break;
    }
  }
  installBridge(window, host.current, act, chinese => {
    ready = true;
    if (zh !== chinese) { zh = chinese; menus.language(zh); }
    sync({});
  });
  menus.discover(tray => sync({ tray }));
  window.webContents.on("did-start-navigation", (_event, _url, inPlace, main) => {
    if (main && !inPlace) ready = false;
  });
  window.on("maximize", () => sync({ maximized: true }));
  window.on("unmaximize", () => sync({ maximized: false }));
  window.on("close", event => {
    if (released) return;
    event.preventDefault();
    if (stopping || state.confirming) return;
    menus.discover(tray => {
      sync({ tray });
      if (state.confirming) return;
      if (tray) window.hide();
      else window.minimize();
    });
  });
  app.on("before-quit", event => {
    if (released) return;
    event.preventDefault();
    requestQuit();
  });
  process.once("SIGTERM", finish);
  process.once("SIGINT", finish);
}

if (!app.requestSingleInstanceLock()) app.quit();
else void app.whenReady().then(start).catch(error => {
  dialog.showErrorBox("Workloom", error instanceof Error ? error.message : "Startup failed");
  app.quit();
});
