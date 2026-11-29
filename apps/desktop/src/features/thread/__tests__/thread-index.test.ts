import { DEFAULT_THREAD_TITLE, deriveThreadTitle, type Run, type WorktreeSlotView } from "@workloom/contracts";
import { describe, expect, it } from "vitest";
import { draftTitle, type DraftSession } from "../draft-store";
import { resolveThreadContext, threadTitle } from "../thread-index";

function makeSlot(git: WorktreeSlotView["git"]): WorktreeSlotView {
  return {
    id: "slot-1",
    projectId: "proj-1",
    checkoutPath: "/tmp/repo",
    readonly: false,
    git,
  };
}

function makeRun(branch: string | null): Run {
  return {
    id: "run-1",
    threadId: "thread-1",
    status: "succeeded",
    createdAt: "2026-11-29T10:00:00.000Z",
    startedAt: "2026-11-29T10:00:01.000Z",
    finishedAt: "2026-11-29T10:00:02.000Z",
    result: null,
    firstContext: {
      projectId: "proj-1",
      worktreeId: "slot-1",
      checkout: { root: "/tmp/repo", head: "abc123", branch },
      selection: { instanceId: "codex-default", model: "gpt-5.4" },
      policy: { cwd: "/tmp/repo", runtimeMode: "auto", interactionMode: "default" },
    },
  };
}

describe("deriveThreadTitle, draftTitle, and threadTitle", () => {
  it("extracts the first non-blank line, collapses whitespace, and truncates to 80 code points", () => {
    expect(deriveThreadTitle("\r\n  \t \u2028  hello   \t world \nsecond line")).toBe("hello world");
    expect(deriveThreadTitle("   \n\r\u2029  ")).toBe(DEFAULT_THREAD_TITLE);
    expect(DEFAULT_THREAD_TITLE).toBe("新对话");

    const eightyOne = `${"a".repeat(79)} word`;
    expect(deriveThreadTitle(eightyOne)).toBe("a".repeat(79));

    const emojiPrompt = `${"🚀".repeat(82)} trailing`;
    expect([...deriveThreadTitle(emojiPrompt)]).toHaveLength(80);
  });

  it("keeps draftTitle identical to deriveThreadTitle and uses DEFAULT_THREAD_TITLE for missing drafts/threads", () => {
    const prompt = `\n  ${"标题".repeat(50)}  \n更多正文`;
    const draft: DraftSession = {
      id: "draft-1",
      reservedThreadId: "thread-1",
      binding: { projectId: null, worktreeId: null },
      prompt,
      phase: "editing",
    };
    expect(draftTitle(draft)).toBe(deriveThreadTitle(prompt));
    expect(draftTitle(undefined)).toBe(DEFAULT_THREAD_TITLE);
    expect(threadTitle(undefined)).toBe(DEFAULT_THREAD_TITLE);
  });
});

describe("resolveThreadContext detached HEAD handling", () => {
  const projectsById = new Map([["proj-1", { name: "Workloom" }]]);

  it("preserves null branch for a live detached HEAD instead of falling back to historical branch", () => {
    const slotsByProject = new Map<string, readonly WorktreeSlotView[]>([
      ["proj-1", [makeSlot({ branch: null, head: "deadbeef", locked: false, prunable: false })]],
    ]);
    const context = resolveThreadContext(
      { projectId: "proj-1", worktreeId: "slot-1" },
      projectsById,
      slotsByProject,
      [makeRun("feature/old-branch")],
    );
    expect(context).toEqual({ projectName: "Workloom", branch: null });
  });

  it("uses live slot git branch when attached", () => {
    const slotsByProject = new Map<string, readonly WorktreeSlotView[]>([
      ["proj-1", [makeSlot({ branch: "milestone/m1.3", head: "deadbeef", locked: false, prunable: false })]],
    ]);
    const context = resolveThreadContext(
      { projectId: "proj-1", worktreeId: "slot-1" },
      projectsById,
      slotsByProject,
      [makeRun("feature/old-branch")],
    );
    expect(context).toEqual({ projectName: "Workloom", branch: "milestone/m1.3" });
  });

  it("falls back to historical checkout branch only when live git metadata is absent", () => {
    const noGitSlots = new Map<string, readonly WorktreeSlotView[]>([
      ["proj-1", [makeSlot(null)]],
    ]);
    expect(resolveThreadContext(
      { projectId: "proj-1", worktreeId: "slot-1" },
      projectsById,
      noGitSlots,
      [makeRun("feature/history")],
    )).toEqual({ projectName: "Workloom", branch: "feature/history" });

    expect(resolveThreadContext(
      { projectId: "proj-1", worktreeId: "slot-1" },
      projectsById,
      new Map(),
      [makeRun("feature/history")],
    )).toEqual({ projectName: "Workloom", branch: "feature/history" });

    expect(resolveThreadContext(
      { projectId: null, worktreeId: null },
      projectsById,
      new Map(),
      [],
    )).toEqual({ projectName: "无项目", branch: null });
  });
});
