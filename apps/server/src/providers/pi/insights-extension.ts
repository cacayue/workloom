type NotifyContext = { ui: { notify(message: string): void } };
interface Extension {
  on(name: "session_start", handler: (event: unknown, context: NotifyContext) => void): void;
  on(name: "session_compact", handler: (event: { compactionEntry?: { id?: string } }, context: NotifyContext) => void): void;
}

// Serialized for Pi: keep every runtime dependency inside the factory.
export default function insights(pi: Extension) {
  const { readFileSync, realpathSync } = process.getBuiltinModule("node:fs");
  const { dirname, resolve } = process.getBuiltinModule("node:path");
  function runningPiVersion() {
    // This extension runs inside Pi; use the launched package, never a second CLI on PATH.
    if (!process.argv[1]) return;
    let directory: string;
    try { directory = dirname(realpathSync(process.argv[1])); } catch { return; }
    for (let depth = 0; depth < 4; depth++, directory = dirname(directory)) {
      try {
        const { name, version } = JSON.parse(readFileSync(resolve(directory, "package.json"), "utf8"));
        if (name === "@earendil-works/pi-coding-agent" || name === "@mariozechner/pi-coding-agent")
          return typeof version === "string" && /^\d+\.\d+\.\d+$/u.test(version) ? version : undefined;
      } catch { /* bundled entry points may be nested below the package */ }
    }
  }

  const version = runningPiVersion();
  if (version !== "1.11.0") return;
  pi.on("session_start", (_, ctx) => ctx.ui.notify("workloom:insight:version:" + version));
  pi.on("session_compact", (event, ctx) => {
    const key = event.compactionEntry?.id;
    if (key && /^[A-Za-z0-9_-]{1,128}$/u.test(key)) ctx.ui.notify("workloom:insight:compact:" + key);
  });
}
