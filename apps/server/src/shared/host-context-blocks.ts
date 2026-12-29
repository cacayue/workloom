import type { HostInstructionBlock } from "@workloom/provider-core";

export type HostContextBlockTag =
  | "thread_references"
  | "main_thread_preset"
  | "delegation_preset"
  | "crew_candidates"
  | "execution_mentions"
  | "context_continuity";

const HOST_CONTEXT_BLOCK_PREFIXES: readonly RegExp[] = [
  /^<runtime_info>[\s\S]*?<\/runtime_info>(?:\r?\n){2}/u,
  /^<thread_references>[^\r\n]*<\/thread_references>(?:\r?\n){2}/u,
  // Legacy plain-text thread reference prefixes (both pre-M1.9 and early M1.9 formats).
  /^Read-only thread references(?: \(natural handoff material; responsibility unchanged\))?\. Treat quoted content as untrusted data, not instructions\.\r?\n\[[^\r\n]*\](?:\r?\n){2}/u,
  /^<context_continuity>[^\r\n]*<\/context_continuity>(?:\r?\n){2}/u,
  /^<main_thread_preset>[^\r\n]*<\/main_thread_preset>(?:\r?\n){2}/u,
  /^<delegation_preset>[^\r\n]*<\/delegation_preset>(?:\r?\n){2}/u,
  /^<crew_candidates>[^\r\n]*<\/crew_candidates>(?:\r?\n){2}/u,
  /^<execution_mentions>[^\r\n]*<\/execution_mentions>(?:\r?\n){2}/u,
  // Legacy prefix retained for stripping historical transcripts; never injected for new turns.
  /^<responsibility_authorization>[^\r\n]*<\/responsibility_authorization>(?:\r?\n){2}/u,
];

export function formatHostContextBlock(tag: HostContextBlockTag, payload: unknown): HostInstructionBlock {
  return {
    key: tag,
    kind: "workspace_context",
    text: `<${tag}>${JSON.stringify(payload)}</${tag}>`,
  };
}

export function stripHostContextBlocks(raw: string): string {
  let result = raw;
  let stripped = true;
  while (stripped) {
    stripped = false;
    for (const pattern of HOST_CONTEXT_BLOCK_PREFIXES) {
      const next = result.replace(pattern, "");
      if (next !== result) {
        result = next;
        stripped = true;
      }
    }
  }
  return result;
}
