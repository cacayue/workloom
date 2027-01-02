import type { SessionDiagnosticStreamPoint } from "@workloom/contracts";

export type DesktopDiagnosticMode = "observe" | "fault" | "finish" | "persist";
export type DesktopDiagnosticPoint = Extract<SessionDiagnosticStreamPoint, { source: "desktop" }>;

export type WindowState = {
  maximized: boolean;
  tray: boolean;
  /** All active slots count towards quit confirmation, including retained queue heads. */
  running: number | "connecting" | "offline";
  held?: number;
  preparing?: number;
  confirming: boolean;
};
export const windowActions = {
  minimize: "minimize", maximize: "maximize", close: "close", quit: "quit", cancel: "cancel", confirm: "confirm", retry: "retry",
} as const;
export type WindowAction = keyof typeof windowActions;
export const menuKeys = { new: "N", settings: ",", sidebar: "B", surface: "\\" } as const;
export type MenuCommand = keyof typeof menuKeys;

const commandsByKey = new Map(Object.entries(menuKeys).map(([command, key]) => [key.toLowerCase(), command as MenuCommand]));

export function menuCommandForKey(key: string, code: string) {
  return commandsByKey.get(code === "Backslash" ? "\\" : key.toLowerCase());
}

export type DesktopCommand = MenuCommand | { threadId: string };

export type DesktopBridge = {
  measurements: boolean;
  flushDrafts: () => void;
  chooseDirectory: () => Promise<string | null>;
  openHtml: (threadId: string, path: string) => Promise<void>;
  revealFile: (threadId: string, path: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  act: (action: WindowAction) => void;
  onState: (listener: (state: WindowState) => void) => () => void;
  onMenu: (listener: (command: DesktopCommand) => void) => () => void;
  recordDiagnostic?: (point: DesktopDiagnosticPoint, mode: DesktopDiagnosticMode, threadId: string) => void;
};
declare global { interface Window { workloomDesktop?: DesktopBridge } }
