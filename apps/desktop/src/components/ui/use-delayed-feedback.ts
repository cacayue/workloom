import { useEffect, useState } from "react";

export const FEEDBACK_DELAY_MS = 300;

export function useDelayedFeedback(pending: boolean) {
  const [visible, setVisible] = useState(false);
  if (!pending && visible) setVisible(false);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setVisible(true), FEEDBACK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);
  return pending && visible;
}
