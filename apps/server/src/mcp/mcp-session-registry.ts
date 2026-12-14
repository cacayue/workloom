import type { DelegationResultMeta, ModelSelection } from "@workloom/contracts";
import { createHash, randomBytes } from "node:crypto";
import type { ProviderOrchestrationMcpMount } from "@workloom/provider-core";
import { orchestrationTools } from "./orchestration-tools.ts";

const instructions = [
  "Delegate independent tasks as needed. Use agent_targets to discover instances, models, options and permissions.",
  "agent_spawn inherits your target unless specified. Default read-only; request workspace-write only for authorized development.",
  "Use agent_ps, agent_read_result and agent_read_thread for progress and evidence. Check readonlyVerification for reviews.",
  "Use agent_follow_up with a fresh commandId to queue or steer; agent_kill only for explicit cancellation.",
].join("\n");
const fingerprint = createHash("sha256").update(JSON.stringify([instructions, orchestrationTools])).digest("hex");
const tools = Object.freeze(orchestrationTools.map(tool => tool.name));
export const MCP_PATH = "/mcp/orchestration";

export interface McpIdentity {
  readonly parentThreadId: string;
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

  issue(parentThreadId: string, instanceId: string, resumeId?: string) {
    const key = (id: string) => JSON.stringify([parentThreadId, instanceId, id]);
    const bearerToken = randomBytes(32).toString("base64url");
    const identity = { parentThreadId, instanceId, createdAt: Date.now() };
    this.sessions.set(bearerToken, identity);
    const mount: ProviderOrchestrationMcpMount = {
      serverName: "workloom_orchestration", endpointUrl: this.endpointUrl, bearerToken, tools,
      instructionFingerprint: fingerprint,
      staticInstructions: resumeId && this.prefixes.get(key(resumeId)) === fingerprint ? "" : instructions,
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

export interface OrchestrationInput {
  readonly target?: ModelSelection;
  readonly refs?: readonly string[];
  readonly result?: DelegationResultMeta;
}

export function appendOrchestrationInput(prompt: string, input?: OrchestrationInput) {
  return input ? prompt + "\n\n@Agent " + JSON.stringify(input) : prompt;
}
