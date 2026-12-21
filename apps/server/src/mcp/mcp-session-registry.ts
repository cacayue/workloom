import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { ProviderOrchestrationMcpMount } from "@workloom/provider-core";
import { boardTools, orchestrationTools, rootTools } from "./orchestration-tools.ts";

const sharedBoardInstructions = [
  "Proactively use board_read({}) then board_write for lasting goals, changes, vetoes, key findings and handoffs, not every turn. Keep it brief; no secrets or private history.",
  "For board_read({after: cursor}), drop removedBlockIds, replace returned blocks even at the same revision, and replace checkedThrough. Advance the cursor only after merging.",
  "Cite sources and mark checkedThrough per reviewed thread with {threadId,inputId} (see currentInput). Only the main agent records decisions: cite one explicit user input, supersede a rejected decision with supersedes:{blockId,revision} and why. Late evidence is a counterexample, not approval.",
  "On recovery check newer inputs per thread; ask if evidence is missing. Send actionable findings directly via a follow-up or task result; the board wakes nobody.",
].join("\n");
const boardInstructions = [
  sharedBoardInstructions,
  "For gaps in your own thread only, use agent_read_thread({threadId, view:'rounds'}) then view:'input' for relevant originals. Never read other threads.",
  "Subagent delegation is unavailable in managed child threads; never use driver-native subagents or claim other members took over work.",
].join("\n");
const sharedRootInstructions = [
  sharedBoardInstructions,
  "For gaps use agent_read_thread per authorized thread: page view rounds back to checkedThrough (include supplements), then view input for relevant originals. Never compare positions across threads.",
  "Use handoff_read({}) to list authorized deliverable responsibilities, receipts, late evidence and same-project root transferTargets (id/title only; bodies stay unreadable without explicit reference). Pass deliverableRef, ownerThreadId or includeCandidate:true to inspect the authoritative source candidate. Natural research handoffs never transfer responsibility.",
  "When the user clearly requests transferring, completing or terminating a deliverable, inspect the source candidate with handoff_read({deliverableRef}) or handoff_read({ownerThreadId}) first and call handoff_transfer directly when the target uniquely matches (never guess if zero or multiple transferTargets match—clarify or ask for the thread link; never transfer for research-only requests). Normal dispatch needs no pre-registration or v0 self-transfer; register A->B atomically at expectedVersion 0 on first formal transfer with associatedDelegationIds/associatedInputIds.",
].join("\n");
const rootInstructions = [
  sharedRootInstructions,
  "Subagent delegation is disabled in this thread; never use driver-native subagents or claim other members took over work.",
].join("\n");
const instructions = [
  sharedRootInstructions,
  "Answer simple requests directly without spawning members. When delegating or when the user asks to assign/split work across members, always use Workloom's agent_spawn (never driver-native subagents, and never claim members started or took over while status is queued or without an accepted agent_spawn handle). Use agent_targets({}) for instances; pass instanceId for models, then instanceId and model for options.",
  "Use agent_presets({}) to list saved presets/crews, then view crew or preset for details; direct users to settings to repair invalid items.",
  "agent_spawn({prompt, requestKey?, presetId?, deliverableRef?, isolation?, runtimeMode?, target?:{instanceId, model, options:[{id,value}]}}): explicit target/options override preset, else inherit. Default shared writable children wait until your active write turn ends—use isolation:'worktree' for parallel writes from HEAD, or end your turn instead of polling or redoing their work. Permissions inherit or narrow; request runtimeMode read-only for reviews.",
  "Give each spawn a distinct stable requestKey. After a lost receipt, call agent_ps({requestKey}) in this parent thread. A match means accepted: do not respawn. If absent, retry only with the same key and payload while delivery is uncertain.",
  "Use agent_ps for progress and agent_read_thread for context. Read results with agent_read_result({handle}) using the returned handle, not delegationId.",
  "Use agent_follow_up({childThreadId, commandId, prompt, deliveryMode?, expectedRunId?, selection?, deliverableRef?}) with a fresh commandId to queue or steer (pass selection to switch model/driver within existing permissions). If a writable member has transferred or closed deliverables, a new follow-up must pass an active deliverableRef currently owned by this parent thread (handoff_read or read-only checks never grant write authority, and never steer an old Run with another deliverableRef; spawn a new member for unregistered unrelated tasks). Use agent_interrupt({handle, expectedRunId, requestKey?}) to stop one active Run without cancelling the member and verify writerExitConfirmed before conflicting writes; agent_kill only for explicit cancellation.",
  "Use agent_record_disposition({handle, disposition, basisInputId?, boardBlockId?, candidateRef?, note?}) to record adopted, rejected or pending_review separately from technical read/consumption.",
].join("\n");
function profile(prefix: string, definitions: typeof orchestrationTools | typeof rootTools | typeof boardTools) {
  return {
    instructions: prefix,
    fingerprint: createHash("sha256").update(JSON.stringify([prefix, definitions])).digest("hex"),
    tools: Object.freeze(definitions.map(tool => tool.name)),
  };
}
const profiles = {
  board: profile(boardInstructions, boardTools),
  root: profile(rootInstructions, rootTools),
  parent: profile(instructions, orchestrationTools),
};
/** Ordered longest-first so Antigravity transcript readback strips the exact mounted instruction prefix. */
export const STATIC_ORCHESTRATION_PREFIXES: readonly string[] = [
  instructions,
  rootInstructions,
  boardInstructions,
];
export type McpScope = keyof typeof profiles;
export const MCP_PATH = "/mcp/orchestration";

export interface McpIdentity {
  readonly sessionKey: string;
  readonly threadId: string;
  readonly scope: McpScope;
  readonly instanceId: string;
  readonly providerSessionId?: string;
  readonly createdAt: number;
}

/** Owned by one RuntimeHost. A credential cannot authorize calls before openSession returns. */
export class McpSessionRegistry {
  private readonly sessions = new Map<string, McpIdentity>();
  private readonly prefixes = new Map<string, string>();
  endpointUrl = "";

  lookup(token: string) { return this.sessions.get(token); }
  revoke(token: string) { this.sessions.delete(token); }

  issue(threadId: string, instanceId: string, resumeId?: string, scope: keyof typeof profiles = "parent") {
    const { fingerprint, tools, instructions: prefix } = profiles[scope];
    const key = (id: string) => JSON.stringify([threadId, instanceId, id]);
    const bearerToken = randomBytes(32).toString("base64url");
    const identity = { sessionKey: randomUUID(), threadId, scope, instanceId, createdAt: Date.now() };
    this.sessions.set(bearerToken, identity);
    const mount: ProviderOrchestrationMcpMount = {
      serverName: "workloom_orchestration", endpointUrl: this.endpointUrl, bearerToken, tools,
      instructionFingerprint: fingerprint,
      staticInstructions: resumeId && this.prefixes.get(key(resumeId)) === fingerprint ? "" : prefix,
    };
    return {
      mount,
      bind: (providerSessionId: string) => {
        if (this.lookup(bearerToken) === identity) this.sessions.set(bearerToken, { ...identity, providerSessionId });
      },
      remember: (id: string) => this.prefixes.set(key(id), fingerprint),
      revoke: () => this.revoke(bearerToken),
    };
  }
}
