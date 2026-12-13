export const desktopResources = {
  "zh-Hans": {
    inspectorReveal: "在文件管理器中定位",
    appMenu: "Workloom 菜单", minimize: "最小化", maximize: "最大化", restoreWindow: "还原窗口",
    trayClose: "隐藏到托盘", windowClose: "关闭到任务栏", quitApp: "退出 Workloom", quitTitle: "退出 Workloom？",
    quitWarning_other: "退出会中断 {{count}} 个正在运行的任务。关闭窗口可以让任务继续在后台运行。",
    quitUnknown: "暂时无法确认任务状态。退出可能中断正在运行的任务。",
    quitCancel: "取消", quitConfirm: "确认退出", trayReady: "关闭窗口后在托盘中运行", trayMissing: "托盘不可用，关闭窗口时将最小化",
    windowChecking: "正在获取任务状态", windowOffline: "正在重新连接", windowRetry: "重试连接",
  },
  en: {
    inspectorReveal: "Show in file manager",
    appMenu: "Workloom menu", minimize: "Minimize", maximize: "Maximize", restoreWindow: "Restore window",
    trayClose: "Hide to tray", windowClose: "Close to taskbar", quitApp: "Quit Workloom", quitTitle: "Quit Workloom?",
    quitWarning_one: "Quitting will interrupt {{count}} active task. Close the window to keep it running in the background.",
    quitWarning_other: "Quitting will interrupt {{count}} active tasks. Close the window to keep them running in the background.",
    quitUnknown: "Task status is unavailable. Quitting may interrupt active tasks.",
    quitCancel: "Cancel", quitConfirm: "Quit", trayReady: "Closing keeps Workloom in the tray", trayMissing: "No tray available. Closing minimizes the window.",
    windowChecking: "Checking tasks", windowOffline: "Reconnecting", windowRetry: "Retry connection",
  },
} as const;
