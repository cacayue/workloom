import { z } from "zod";
import {
  delegationTargetSchema, attachmentRefSchema, MAX_MESSAGE_ATTACHMENTS, type Project, type ThreadBinding, type ThreadSummary,
} from "@workloom/contracts";
import { api } from "@/api/orpc-client";
import { wireSelection } from "./api";
import { mergeSidebarPreferences, useUiStore } from "@/stores/ui-store";
import { usableSlot } from "./composer-options";
import { useDraftStore, type DraftSession, type ThreadInput } from "./draft-store";
import { chipReferences, queuedDocument } from "./reference-clipboard";

export type TransferTargets = { projects: readonly Project[]; rows: readonly ThreadSummary[] };
const maxBytes = 5 * 1024 * 1024;
const key = z.string().min(1).max(256).refine(id => !(id in Object.prototype));
const ids = z.array(key).max(10000);
const binding = z.union([
  z.strictObject({ projectId: key, worktreeId: key.nullable() }),
  z.strictObject({ projectId: z.null(), worktreeId: z.null() }),
]);
const archive = z.strictObject({
  format: z.literal("workloom.local"), version: z.literal(1),
  drafts: z.array(z.strictObject({
    id: key, target: z.enum(["draft", "thread"]), binding, prompt: z.string(), delegationTarget: delegationTargetSchema.exactOptional(),
    attachments: z.array(attachmentRefSchema).max(MAX_MESSAGE_ATTACHMENTS), references: ids,
  }).refine(item => item.prompt.trim() || item.attachments.length || item.delegationTarget)).max(2000),
  preferences: z.strictObject({ pinnedThreadIds: ids, pinnedProjectIds: ids, collapsedProjectIds: ids }),
});
type RecordEntry = z.infer<typeof archive>["drafts"][number];

function content(input: ThreadInput) {
  return { prompt: input.prompt, ...(input.delegationTarget && { delegationTarget: wireSelection(input.delegationTarget) }),
    attachments: input.attachments ?? [], references: chipReferences(input.chipDoc).map(ref => ref.threadId) };
}

function bindingOf({ projectId, worktreeId }: ThreadBinding): ThreadBinding {
  return projectId === null ? { projectId: null, worktreeId: null } : { projectId, worktreeId };
}

export function downloadDrafts({ rows }: TransferTargets) {
  const local = useDraftStore.getState();
  const drafts: RecordEntry[] = [];
  const threads = new Map(rows.map(row => [row.id, row]));
  for (const input of Object.values(local.drafts)) {
    if (input.phase !== "editing" || input.pending || !(input.prompt.trim() || input.attachments?.length || input.delegationTarget)) continue;
    drafts.push({ target: "draft", id: input.id, binding: bindingOf(input.binding), ...content(input) });
  }
  for (const [id, input] of Object.entries(local.threadInputs)) {
    const thread = threads.get(id);
    if (!thread || input.pendingCommand || input.commandId || !(input.prompt.trim() || input.attachments?.length || input.delegationTarget)) continue;
    drafts.push({ target: "thread", id, binding: bindingOf(thread), ...content(input) });
  }
  const { pinnedThreadIds, pinnedProjectIds, collapsedProjectIds } = useUiStore.getState();
  const data = archive.parse({ format: "workloom.local", version: 1, drafts, preferences: { pinnedThreadIds, pinnedProjectIds, collapsedProjectIds } });
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  if (blob.size > maxBytes) throw new Error("Export exceeds local storage limit");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "workloom-drafts-v1.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return drafts.length;
}

async function available(entry: RecordEntry) {
  for (const ref of entry.attachments) {
    if (!ref.id.startsWith("pending-")) return false;
    const response = await fetch("/api/attachments/" + encodeURIComponent(ref.id) + "/content", { cache: "no-store" });
    await response.body?.cancel();
    if (!response.ok || Number(response.headers.get("content-length")) !== ref.sizeBytes) return false;
  }
  return true;
}

export async function previewDrafts(file: File, { projects, rows }: TransferTargets) {
  if (file.size > maxBytes) throw new Error("Invalid file size");
  const data = archive.parse(JSON.parse(await file.text()));
  const active = new Map(projects.filter(project => project.status === "active").map(project => [project.id, project]));
  const threads = new Map(rows.filter(row => !row.archivedAt).map(row => [row.id, row]));
  const slots = new Map<string, Set<string>>();
  async function valid(entry: RecordEntry) {
    const { projectId, worktreeId } = entry.binding;
    if (entry.target === "thread") {
      const thread = threads.get(entry.id);
      if (!thread || projectId !== thread.projectId || worktreeId !== thread.worktreeId) return false;
    }
    if (entry.references.some(id => !threads.has(id))) return false;
    if (projectId) {
      const project = active.get(projectId);
      if (!project) return false;
      if (worktreeId) {
        if (!slots.has(projectId)) {
          const list = await api.projects.listWorktreeSlots({ params: { projectId } });
          slots.set(projectId, new Set(list.filter(slot => usableSlot(slot, project)).map(slot => slot.id)));
        }
        if (!slots.get(projectId)?.has(worktreeId)) return false;
      }
    }
    return available(entry);
  }
  const before = useDraftStore.getState();
  const drafts = { ...before.drafts };
  const threadInputs = { ...before.threadInputs };
  const summary = { added: 0, copies: 0, skipped: 0, duplicates: 0, preferences: 0 };
  for (const entry of data.drafts) {
    if (!await valid(entry)) { summary.skipped++; continue; }
    const { id, target, prompt, attachments, references } = entry;
    const input = { prompt, delegationTarget: entry.delegationTarget, attachments, chipDoc: queuedDocument(prompt, references.map(threadId => ({ threadId }))) };
    const existing: ThreadInput | undefined = target === "draft" ? drafts[id] : threadInputs[id];
    const matches = (saved: ThreadInput) => JSON.stringify(content(saved)) === JSON.stringify(content(input));
    const sameDraft = (saved: DraftSession) => !saved.pending && saved.phase === "editing"
      && saved.binding.projectId === entry.binding.projectId && saved.binding.worktreeId === entry.binding.worktreeId && matches(saved);
    if (target === "thread" && !existing) {
      threadInputs[id] = input;
    } else {
      if (target === "thread" && existing && !existing.pendingCommand && !existing.commandId && matches(existing)) {
        summary.duplicates++;
        continue;
      }
      // Never alter a pending command or overwrite a different local draft.
      let key = target === "draft" ? id : "web-thread-" + id;
      let suffix = 0;
      while (drafts[key] && !sameDraft(drafts[key])) key = "web-" + target + "-" + id + "-" + ++suffix;
      if (drafts[key]) { summary.duplicates++; continue; }
      if (existing) summary.copies++;
      drafts[key] = {
        id: key, reservedThreadId: crypto.randomUUID(), binding: entry.binding, phase: "editing",
        isolateInWorktree: false, isolateBaseBranch: null, ...input,
      };
    }
    summary.added++;
  }
  const prefs = data.preferences;
  const ui = useUiStore.getState();
  function additions(ids: string[], targets: ReadonlyMap<string, unknown>, current: readonly string[]) {
    const next = [...new Set(ids)].filter(id => targets.has(id) && !current.includes(id));
    summary.skipped += ids.filter(id => !targets.has(id)).length;
    summary.preferences += next.length;
    return next;
  }
  const pinned = additions(prefs.pinnedThreadIds, threads, ui.pinnedThreadIds);
  const projectPins = additions(prefs.pinnedProjectIds, active, ui.pinnedProjectIds);
  const collapsed = additions(prefs.collapsedProjectIds, active, ui.collapsedProjectIds);
  return { summary, apply() {
    const current = useDraftStore.getState();
    if (current.drafts !== before.drafts || current.threadInputs !== before.threadInputs) throw new Error("Drafts changed");
    if (summary.added) {
      try { useDraftStore.setState({ drafts, threadInputs }); }
      catch (error) {
        // Zustand updates memory before persisting; keep both views aligned on quota failure.
        useDraftStore.setState({ drafts: before.drafts, threadInputs: before.threadInputs });
        throw error;
      }
    }
    if (summary.preferences) mergeSidebarPreferences(pinned, projectPins, collapsed);
  } };
}
