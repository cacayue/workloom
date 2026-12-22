import type { HostInstructionBlock } from "@workloom/provider-core";
import { RUNTIME_MODES, type RuntimeMode } from "@workloom/contracts";

// Codex silently truncates each additionalContext entry over 1,000 tokens (UTF-8 bytes / 4).
const CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES = 4_000;

function splitUtf8Chunks(text: string, maxBytes: number): readonly string[] {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) {
    return [text];
  }
  const chunks: Array<string> = [];
  let start = 0;
  let chunkBytes = 0;
  for (let i = 0; i < text.length; ) {
    const codePoint = text.codePointAt(i)!;
    const charLen = codePoint > 0xffff ? 2 : 1;
    const charBytes =
      codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
    if (chunkBytes + charBytes > maxBytes && i > start) {
      chunks.push(text.slice(start, i));
      start = i;
      chunkBytes = 0;
    }
    chunkBytes += charBytes;
    i += charLen;
  }
  if (start < text.length) {
    chunks.push(text.slice(start));
  }
  return chunks;
}

export function buildAdditionalContext(
  blocks: readonly HostInstructionBlock[],
): Record<string, { readonly kind: "application"; readonly value: string }> | undefined {
  if (blocks.length === 0) {
    return undefined;
  }
  const entries: Record<string, { readonly kind: "application"; readonly value: string }> = {};
  for (const block of blocks) {
    const chunks = splitUtf8Chunks(block.text, CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES);
    if (chunks.length === 1) {
      entries[block.key] = { kind: "application", value: chunks[0]! };
      continue;
    }
    // Number keys with zero-padding because Codex emits additionalContext entries in key order.
    const padWidth = Math.max(2, String(chunks.length).length);
    for (let index = 0; index < chunks.length; index += 1) {
      const key = `${block.key}_${String(index + 1).padStart(padWidth, "0")}`;
      entries[key] = { kind: "application", value: chunks[index]! };
    }
  }
  return entries;
}

export interface CodexExecutionPolicy {
  readonly approvalsReviewer: "user" | "auto_review";
  readonly approvalPolicy: "untrusted" | "on-request" | "never";
  readonly sandbox: "read-only" | "workspace-write" | "danger-full-access";
  readonly sandboxPolicy:
    | { readonly type: "readOnly" }
    | { readonly type: "workspaceWrite" }
    | { readonly type: "dangerFullAccess" };
}

const workspaceWrite = (approvalsReviewer: CodexExecutionPolicy["approvalsReviewer"]): CodexExecutionPolicy => ({
  approvalsReviewer,
  approvalPolicy: "on-request",
  sandbox: "workspace-write",
  sandboxPolicy: { type: "workspaceWrite" },
});

const policies = {
  "read-only": { approvalsReviewer: "user", approvalPolicy: "never", sandbox: "read-only", sandboxPolicy: { type: "readOnly" } },
  "approval-required": { approvalsReviewer: "user", approvalPolicy: "untrusted", sandbox: "read-only", sandboxPolicy: { type: "readOnly" } },
  "auto-accept-edits": workspaceWrite("user"),
  auto: workspaceWrite("auto_review"),
  "full-access": { approvalsReviewer: "user", approvalPolicy: "never", sandbox: "danger-full-access", sandboxPolicy: { type: "dangerFullAccess" } },
} satisfies Record<RuntimeMode, CodexExecutionPolicy>;

export const executionModes = RUNTIME_MODES.filter(mode => Object.hasOwn(policies, mode));

export function mapRuntimeModeToCodexPolicy(mode: RuntimeMode): CodexExecutionPolicy {
  return policies[mode];
}
