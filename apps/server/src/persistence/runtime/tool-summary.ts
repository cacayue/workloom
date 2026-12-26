import type { ThreadToolCall } from "@workloom/contracts";

// Only fixed vocabulary crosses the archive boundary. Never retain arguments,
// arbitrary output lines or file paths from a provider's display fields.
const commands = /^(?:git (?:status|diff|log|branch|show|checkout|add|commit)|(?:npm|pnpm|yarn) (?:run )?(?:test|build|lint|typecheck)|rg|grep|ls|cat|pwd|find|sed|head|tail|node|python3?)(?=\s|$)/;
const diagnostics = [
  "not a git repository", "permission denied", "no such file or directory",
  "command not found", "operation not permitted", "connection refused", "timed out",
];

export function toolSummary(call: ThreadToolCall) {
  const { actionKind, detail } = call;
  const command = detail?.command ?? (actionKind === "command" ? call.target : undefined);
  const plain = command?.trim().replace(/^(?:\/bin\/)?(?:bash|sh|zsh) -lc ["'](.*)["']$/s, "$1").replace(/^rtk /, "");
  const prefix = plain?.match(commands)?.[0];
  const title = prefix && (prefix === plain ? prefix : prefix + " …");
  const output = call.status === "failed" ? detail?.output?.slice(-4096).toLowerCase() : undefined;
  const reason = output && diagnostics.find(text => output.includes(text));
  const { exitCode, additions, deletions } = detail ?? {};
  const empty = detail?.output === "" && call.status !== "running";
  const facts = {
    ...(reason && { errorSummary: reason }),
    ...(empty && { output: "" }),
    ...(exitCode !== undefined && { exitCode }),
    ...(additions !== undefined && { additions }),
    ...(deletions !== undefined && { deletions }),
  };
  return {
    ...(actionKind && { actionKind }),
    ...(title && { title }),
    ...(Object.keys(facts).length && { detail: facts }),
  };
}
