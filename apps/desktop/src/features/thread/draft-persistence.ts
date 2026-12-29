import { create } from "zustand";
import type { StateStorage } from "zustand/middleware";

// Storage errors are per window, not part of the data we are trying to save.
export const useDraftSaveError = create<"unsaved" | "notSent" | null>(() => null);

export const draftStorage: StateStorage = {
  getItem: key => localStorage.getItem(key),
  removeItem: key => localStorage.removeItem(key),
  setItem(key, value) {
    try {
      localStorage.setItem(key, value);
      useDraftSaveError.setState(null);
    } catch (error) {
      if (!(error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "SecurityError"))) throw error;
      useDraftSaveError.setState("unsaved");
    }
  },
};
