export type WindowState = {
  maximized: boolean;
  tray: boolean;
  running: number | "connecting" | "offline";
  confirming: boolean;
};
export const windowActions = {
  minimize: "minimize", maximize: "maximize", close: "close", quit: "quit", cancel: "cancel", confirm: "confirm", retry: "retry",
} as const;
export type WindowAction = keyof typeof windowActions;
export type DesktopCommand = "new" | "settings" | "sidebar" | "surface" | { threadId: string };

export type DesktopBridge = {
  measurements: boolean;
  chooseDirectory: () => Promise<string | null>;
  revealFile: (threadId: string, path: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  act: (action: WindowAction) => void;
  onState: (listener: (state: WindowState) => void) => () => void;
  onMenu: (listener: (command: DesktopCommand) => void) => () => void;
};
declare global { interface Window { workloomDesktop?: DesktopBridge } }
