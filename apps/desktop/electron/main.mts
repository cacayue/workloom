import { app, BrowserWindow, dialog, protocol, session } from "electron";
import { sessionDiagnosticIdSchema, type SessionDiagnosticBuild } from "@workloom/contracts";
import { mkdirSync, readFileSync, realpathSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { DesktopDiagnosticMode, DesktopDiagnosticPoint, WindowAction, WindowState } from "../src/lib/desktop.ts";
import { installBridge } from "./bridge.mts";
import { windowPlacement } from "./geometry.mts";
import { manageHost } from "./host.mts";
import { nativeMenus } from "./menus.mts";
import { origin, serve, trustedPage } from "./protocol.mts";
import { observeTasks } from "./tasks.mts";

const home = resolve(process.env.WORKLOOM_HOME ?? join(homedir(), app.isPackaged ? ".workloom" : ".workloom-dev"));
const stateDir = resolve(process.env.WORKLOOM_STATE_DIR ?? join(home, "state"));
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

type DiagnosticRecorder = {
  record: (point: DesktopDiagnosticPoint, mode?: DesktopDiagnosticMode) => void;
  stop: () => Promise<void>;
};

const diagnosticsEnabled = process.env.WORKLOOM_SESSION_DIAGNOSTICS !== "0";

function resolveDiagnosticBuild(hostDirectory: string): SessionDiagnosticBuild {
  if (!app.isPackaged) return { kind: "development" };
  try {
    const raw = readFileSync(join(hostDirectory, "build-id"), "utf8").trim();
    const parsed = sessionDiagnosticIdSchema.safeParse(raw);
    return parsed.success ? { kind: "release", id: parsed.data } : { kind: "unknown" };
  } catch {
    return { kind: "unknown" };
  }
}

function loadDiagnosticRecorder(hostDirectory: string): Promise<DiagnosticRecorder | undefined> {
  if (!diagnosticsEnabled) return Promise.resolve(undefined);
  const entry = pathToFileURL(join(hostDirectory, "bin", "diagnostic-recorder.js")).href;
  return import(entry).then(module => {
    const factory = (module as {
      createSessionDiagnosticRecorder?: (options: {
        stateDir: string;
        source: "desktop";
        build: SessionDiagnosticBuild;
      }) => DiagnosticRecorder;
    }).createSessionDiagnosticRecorder;
    if (typeof factory !== "function") return undefined;
    return factory({ stateDir, source: "desktop", build: resolveDiagnosticBuild(hostDirectory) });
  }).catch(() => undefined);
}

function start() {
  const hostDirectory = join(app.isPackaged ? process.resourcesPath : app.getAppPath(), "host");
  let diagnostics: DiagnosticRecorder | undefined;
  let stopping = false;
  const diagnosticsReady = loadDiagnosticRecorder(hostDirectory).then(recorder => {
    if (!recorder) return undefined;
    if (stopping) {
      void recorder.stop().catch(() => {});
      return undefined;
    }
    diagnostics = recorder;
    return recorder;
  });
  const icon = join(app.getAppPath(), "workloom.png");
  const placement = windowPlacement(profile);
  const window = new BrowserWindow({
    ...placement.size, show: false, frame: false, autoHideMenuBar: true, icon, title: "Workloom",
    webPreferences: { additionalArguments: [...(measure ? ["--a2-measurements"] : []), ...(diagnosticsEnabled ? ["--session-diagnostics"] : [])], sandbox: true, contextIsolation: true, nodeIntegration: false, preload: join(app.getAppPath(), "preload.cjs") },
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
  let released = false;
  let ready = false;
  let connectedOnce = false;
  let resumeStartup: ((retry: boolean) => void) | undefined;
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
    void observeTasks(connection, signal, (counts, finished) => {
      sync(counts);
      if (finished) menus.notify(finished);
    }).catch(() => {
      if (signal.aborted) return;
      sync({ running: "offline" });
      setTimeout(() => { if (!signal.aborted) watch(); }, 2500);
    });
  }
  // Host replacement reloads the renderer. Keep only outstanding stream identities
  // in this window; never forward the routing key to the diagnostic writer.
  const interrupted = new Map<string, { streamId: string; until: number }>();
  let resuming = new Map<string, { streamId: string; until: number }>();
  const host = manageHost({
    home, measure, directory: hostDirectory,
    connected() {
      if (window.isDestroyed()) return;
      watch();
      // A replacement Host needs a fresh renderer view; first connection preserves the local draft and focus.
      if (connectedOnce && window.webContents.getURL()) {
        resuming = new Map(interrupted);
        window.reload();
      }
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
    async askRetry(reason) {
      const detail = reason === "HOST_BUSY"
        ? (zh ? "此数据目录已被占用或无法确认写入者。请先退出使用它的 Web Host 或桌面应用，再重试。"
          : "Cannot acquire the data directory. Quit any Web Host or desktop app using it, then retry.")
        : undefined;
      const { response } = await dialog.showMessageBox({
        type: "error", title: "Workloom", message: zh ? "无法连接本地服务" : "Cannot connect to the local Host",
        ...(detail && { detail }), buttons: zh ? ["重试", "退出"] : ["Retry", "Quit"], defaultId: 0, cancelId: -1,
      });
      if (response === 1) finish();
      if (stopping || response === 0) return !stopping;
      // Dismissal pauses this supervisor; watching tasks cannot start a missing Host.
      sync({ running: "offline" });
      return new Promise<boolean>(resolve => { resumeStartup = resolve; });
    },
  });
  serve(join(app.getAppPath(), "renderer"), host.current, host.initial);
  window.once("ready-to-show", restore);
  void window.loadURL(origin + "/");
  function finish() {
    if (stopping) return;
    stopping = true;
    resumeStartup?.(false);
    resumeStartup = undefined;
    menus.dispose();
    const stopDiagnostics = diagnosticsReady.then(recorder => (recorder ?? diagnostics)?.stop());
    void Promise.allSettled([host.stop(), stopDiagnostics]).finally(() => { released = true; app.quit(); });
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
      case "retry":
        if (state.running !== "offline") break;
        if (resumeStartup) {
          resumeStartup(true);
          resumeStartup = undefined;
        } else watch();
        break;
    }
  }
  installBridge(window, host.current, act, chinese => {
    ready = true;
    if (zh !== chinese) { zh = chinese; menus.language(zh); }
    sync({});
  }, diagnosticsEnabled ? (point, mode, threadId) => {
    if (!diagnostics) return;
    const now = performance.now();
    for (const [id, entry] of interrupted) {
      if (entry.until <= now) { interrupted.delete(id); resuming.delete(id); }
    }
    const prior = resuming.get(threadId);
    const streamId = prior?.streamId ?? point.streamId;
    if (mode === "fault") interrupted.set(threadId, { streamId, until: now + 60_000 });
    const recovered = point.kind === "desktop_recovery" && point.phase === "operable";
    if (recovered || (point.kind === "desktop_close" && point.reason !== "reconnect")) {
      interrupted.delete(threadId);
      resuming.delete(threadId);
    }
    diagnostics.record({ ...point, streamId }, prior && recovered ? "finish" : mode);
  } : undefined);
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
