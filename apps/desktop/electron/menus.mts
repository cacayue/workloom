import { execFile } from "node:child_process";
import { Menu, nativeImage, Notification, Tray, type BrowserWindow } from "electron";
import { menuCommandForKey, menuKeys, type DesktopCommand, type MenuCommand, type WindowState } from "../src/lib/desktop.ts";

export function nativeMenus(window: BrowserWindow, icon: string, restore: () => void, quit: () => void) {
  let zh = true;
  let tray: Tray | undefined;
  let disposed = false;
  let probe = 0;
  const messages = new Set<Notification>();
  // Native accelerators run before renderer keydown and repeat while held.
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || !input.control || input.alt || input.shift || input.meta) return;
    if ((input.isAutoRepeat || input.isComposing) && menuCommandForKey(input.key, input.code)) event.preventDefault();
  });
  function send(command: DesktopCommand) {
    restore();
    window.webContents.send("desktop:menu", command);
  }
  function item(command: MenuCommand, label: string) {
    return { label, accelerator: "Ctrl+" + menuKeys[command], click: () => send(command) };
  }
  function language(chinese: boolean) {
    zh = chinese;
    Menu.setApplicationMenu(Menu.buildFromTemplate([{
      label: "Workloom", submenu: [
        item("new", zh ? "新建对话" : "New conversation"),
        item("settings", zh ? "设置" : "Settings"),
        { type: "separator" },
        { label: zh ? "关闭窗口" : "Close window", accelerator: "Ctrl+W", click: () => window.close() },
        { label: zh ? "退出 Workloom" : "Quit Workloom", accelerator: "Ctrl+Q", click: quit },
      ],
    }, { role: "editMenu" }, {
      label: zh ? "视图" : "View", submenu: [
        item("sidebar", zh ? "切换侧栏" : "Toggle sidebar"),
        item("surface", zh ? "切换右侧工作面" : "Toggle inspector"),
        { role: "reload" }, { role: "togglefullscreen" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" },
      ],
    }]));
  }
  function sync(running: WindowState["running"]) {
    if (!tray) return;
    const status = typeof running === "number" ? zh ? running + " 个活动任务" : "Active tasks: " + running
      : zh ? "正在连接" : "Connecting";
    tray.setToolTip("Workloom · " + status);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: zh ? "打开 Workloom" : "Open Workloom", click: restore },
      { label: status, enabled: false },
      { type: "separator" },
      { label: zh ? "退出 Workloom" : "Quit Workloom", click: quit },
    ]));
  }
  function discover(available: (value: boolean) => void) {
    // Electron can construct a Tray even when the Linux desktop has no tray host.
    const generation = ++probe;
    execFile("/usr/bin/gdbus", ["call", "--session", "--dest", "org.kde.StatusNotifierWatcher",
      "--object-path", "/StatusNotifierWatcher", "--method", "org.freedesktop.DBus.Properties.Get",
      "org.kde.StatusNotifierWatcher", "IsStatusNotifierHostRegistered"], { timeout: 1500 }, (error, stdout) => {
      if (disposed || generation !== probe || window.isDestroyed()) return;
      if (!error && stdout.includes("<true>")) {
        try {
          if (!tray) {
            tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 24 }));
            tray.on("click", restore);
          }
        } catch { console.warn("Tray unavailable"); }
      } else { tray?.destroy(); tray = undefined; }
      available(Boolean(tray));
    });
  }
  function notify(threadId: string) {
    if (window.isFocused() || !Notification.isSupported()) return;
    try {
      const message = new Notification({ title: "Workloom", body: zh ? "任务已结束，点击查看对话。" : "Task finished. Open conversation.", icon });
      messages.add(message);
      message.on("click", () => { messages.delete(message); send({ threadId }); });
      message.on("close", () => messages.delete(message));
      message.on("failed", () => messages.delete(message));
      message.show();
    } catch { console.warn("Desktop notifications unavailable"); }
  }
  function dispose() {
    disposed = true;
    tray?.destroy();
    tray = undefined;
    for (const message of messages) message.close();
    messages.clear();
  }
  return { language, sync, discover, notify, dispose };
}
