import type { ReactNode } from "react";
import { useDelayedFeedback } from "./use-delayed-feedback";

export function DelayedFeedback({ children }: { children: ReactNode }) {
  return useDelayedFeedback(true) ? children : null;
}
