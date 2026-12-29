import { useEffect, useState } from "react";
import type { ModelSelection } from "@workloom/contracts";

// Presentation only: never feed a previous label into model selection or dispatch.
const previewKey = "workloom:last-model-label";
export function useModelPreview(scope: string | undefined, selection: ModelSelection | undefined, name?: string, effort?: string, optionId?: string, choice?: string) {
  const [previous] = useState(() => {
    if (scope === undefined) return;
    try {
      const record = JSON.parse(localStorage.getItem(previewKey) ?? "null");
      if (typeof record?.name === "string" && typeof record.instanceId === "string" &&
        typeof record.model === "string" && typeof record.scope === "string" &&
        (record.effort === undefined || typeof record.effort === "string")) {
        return record as { scope: string; instanceId: string; model: string; name: string; effort?: string; optionId?: string; choice?: string };
      }
    } catch {
      // Storage can be unavailable in a restricted browser.
    }
  });
  const instanceId = selection?.instanceId;
  const model = selection?.model;
  useEffect(() => {
    if (scope === undefined || !name || !instanceId || !model) return;
    try {
      localStorage.setItem(previewKey, JSON.stringify({ scope, instanceId, model, optionId, choice, name, effort }));
    } catch {
      // A display hint must not block composing.
    }
  }, [scope, instanceId, model, optionId, choice, name, effort]);
  if (!previous || previous.scope !== scope) return;
  if (selection && (previous.instanceId !== instanceId || previous.model !== model)) return;
  const explicit = selection?.options?.find(option => option.id === previous.optionId);
  if (explicit && explicit.value !== previous.choice) return;
  return previous;
}
