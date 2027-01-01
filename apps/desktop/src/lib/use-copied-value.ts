import { notifyFailure } from "./feedback-toast";
import { useEffect, useRef, useState } from "react";

// Only the last completed clipboard write may mark its original control as copied.
export function useCopiedValue(scope?: string | boolean, feedback: "toast" | "manual" = "toast") {
  const [copied, setCopied] = useState<string | null>(null);
  const request = useRef(0);
  const timer = useRef(0);
  const [previous, setPrevious] = useState(scope);
  if (previous !== scope) {
    setPrevious(scope);
    setCopied(null);
  }
  useEffect(() => () => {
    request.current++;
    window.clearTimeout(timer.current);
  }, [scope]);

  async function copy(value: string, write: () => void | Promise<void> = () => navigator.clipboard.writeText(value)) {
    const origin = document.activeElement;
    const id = ++request.current;
    window.clearTimeout(timer.current);
    setCopied(null);
    try {
      await write();
    } catch {
      if (id !== request.current) return;
      if (feedback === "toast") notifyFailure("copyUnavailable", origin);
      return false;
    }
    if (id !== request.current) return;
    setCopied(value);
    timer.current = window.setTimeout(() => setCopied(null), 1500);
    return true;
  }
  return { copied, copy };
}
