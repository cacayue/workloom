interface SessionEntry {
  type: string;
  timestamp: string;
  message?: { role: string; toolsAdded?: unknown[]; toolsRemoved?: unknown[] };
}

interface Context {
  cwd: string;
  ui: {
    notify(message: string): void;
    confirm(
      title: string,
      message: string,
      options: { timeout: number },
    ): Promise<boolean>;
  };
}
interface Extension {
  getActiveTools?(): string[];
  getSettings?(): { defaultTools?: string[] };
  setActiveTools?(names: string[]): void;
  on(
    name: "session_start",
    handler: (event: unknown, context: Context & { sessionManager: { getBranch(): SessionEntry[] } }) => void,
  ): void;
  on(
    name: "tool_call",
    handler: (
      event: {
        toolName: string;
        toolCallId: string;
        input: Record<string, unknown>;
      },
      context: Context,
    ) => Promise<{ block: true; reason: string } | undefined>,
  ): void;
}

// Serialized for Pi: keep every runtime dependency inside the factory.
export default function policy(pi: Extension) {
  const { readFileSync, realpathSync } = process.getBuiltinModule("node:fs");
  const { resolve, sep } = process.getBuiltinModule("node:path");
  function restoredFromReadOnly(entries: SessionEntry[]) {
    const file = process.env.WORKLOOM_PI_READ_ONLY_HISTORY;
    if (!file) return false;
    const change = entries.findLast(({ type, message }) =>
      type === "message" && message?.role === "system" &&
      (message.toolsAdded?.length || message.toolsRemoved?.length),
    );
    if (!change) return false;
    const at = Date.parse(change.timestamp);
    const intervals: { from: string; through: string }[] = JSON.parse(readFileSync(file, "utf8"));
    return intervals.some(({ from, through }) => Date.parse(from) <= at && at <= Date.parse(through));
  }

  const mode = process.env.WORKLOOM_PI_MODE;
  const mountedTools = new Set(process.env.WORKLOOM_PI_TOOLS?.split(",").filter(Boolean));
  const denied = {
    block: true,
    reason: "Workloom denied this operation",
  } as const;
  pi.on("tool_call", async (event, ctx) => {
    if (mode === "configuration") return denied;
    if (mode === "full-access" || mountedTools.has(event.toolName)) return;
    if (["read", "grep", "find", "ls"].includes(event.toolName)) {
      try {
        const root = realpathSync(ctx.cwd);
        const path = realpathSync(resolve(root, String(event.input.path ?? ".")));
        if (path === root || path.startsWith(root + sep)) return;
      } catch {
        return denied;
      }
    }
    if (mode !== "approval-required") return denied;
    const approved = await ctx.ui.confirm(
      "workloom:approval:v1",
      JSON.stringify({
        id: event.toolCallId,
        tool: event.toolName,
        input: event.input,
      }),
      { timeout: 5 * 60 * 1000 },
    );
    return approved ? undefined : denied;
  });
  pi.on("session_start", (_, ctx) => {
    if (
      (mode === "approval-required" || mode === "full-access") &&
      pi.getActiveTools && pi.setActiveTools && pi.getSettings
    ) {
      const active = new Set(pi.getActiveTools());
      const size = active.size;
      // Pi replays the previous read-only loadout. Only add tools: removing
      // restored names also discards pending MCP registrations.
      if (restoredFromReadOnly(ctx.sessionManager.getBranch())) {
        const defaults = pi.getSettings().defaultTools ?? ["read", "bash", "edit", "write"];
        for (const name of defaults) active.add(name);
      }
      for (const name of mountedTools) active.add(name);
      if (active.size !== size) pi.setActiveTools([...active]);
    }
    if (mode === "configuration" && pi.getActiveTools?.().length !== 0) return;
    ctx.ui.notify("workloom:policy:v1:" + mode);
  });
}
