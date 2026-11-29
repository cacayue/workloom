import type { Project, ServerProvider, WorktreeSlotView } from "@workloom/contracts";

export function slotLabel(slot: WorktreeSlotView) {
  return slot.git?.branch ?? (slot.git?.head ? `Detached · ${slot.git.head.slice(0, 8)}` : slot.checkoutPath.split(/[\\/]/).at(-1) || slot.checkoutPath);
}

export function usableSlot(slot: WorktreeSlotView, project: Project) {
  return project.repositoryIdentity === null || !!slot.git && !slot.git.prunable;
}

export function readyModels(provider: ServerProvider) {
  return provider.status === "ready" && provider.installed && provider.enabled ? provider.models : [];
}
