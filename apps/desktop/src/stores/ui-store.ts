import { create } from "zustand";

type Theme = "dark" | "light";
interface UiState {
  theme: Theme;
  setTheme(theme: Theme): void;
  toggleTheme(): void;
  rightSurfaceOpen: boolean;
  setRightSurfaceOpen(open: boolean): void;
  toggleRightSurface(): void;
  rightSurfaceWidth: number;
  setRightSurfaceWidth(width: number): void;
  settingsOpen: boolean;
  setSettingsOpen(open: boolean): void;
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
  setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
    try { localStorage.setItem("workloom-theme", theme); } catch { /* Storage may be unavailable. */ }
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === "dark" ? "light" : "dark"),
  rightSurfaceOpen: false,
  setRightSurfaceOpen: rightSurfaceOpen => set({ rightSurfaceOpen }),
  toggleRightSurface: () => set(state => ({ rightSurfaceOpen: !state.rightSurfaceOpen })),
  rightSurfaceWidth: 400,
  setRightSurfaceWidth: width => set({ rightSurfaceWidth: Math.max(320, Math.min(680, width)) }),
  settingsOpen: false,
  setSettingsOpen: settingsOpen => set({ settingsOpen }),
}));
