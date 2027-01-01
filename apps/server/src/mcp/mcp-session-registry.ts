import type { PrepareMount } from "../shared/ports/session-mount.ts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { ProviderOrchestrationMcpMount } from "@workloom/provider-core";
import { diagnosticTools, boardTools, orchestrationTools, rootTools } from "./orchestration-tools.ts";

import { instructions, rootInstructions, boardInstructions } from "../shared/orchestration-instructions.ts";
export { STATIC_ORCHESTRATION_PREFIXES } from "../shared/orchestration-instructions.ts";

function profile(prefix: string, definitions: readonly (typeof orchestrationTools[number] | typeof rootTools[number] | typeof boardTools[number] | typeof diagnosticTools[number])[]) {
  return {
    definitions,
    instructions: prefix,
    fingerprint: createHash("sha256").update(JSON.stringify([prefix, definitions])).digest("hex"),
    tools: Object.freeze(definitions.map(tool => tool.name)),
  };
}
function createProfiles(capture: boolean) {
  const extra = capture ? diagnosticTools : [];
  return {
    board: profile(boardInstructions, [...boardTools, ...extra]),
    root: profile(rootInstructions, [...rootTools, ...extra]),
    parent: profile(instructions, [...orchestrationTools, ...extra]),
  };
}
const profiles = createProfiles(true);
const defaultProfiles = createProfiles(false);
export type McpScope = keyof typeof profiles;
const knownTools = new Set<string>(Object.values(profiles).flatMap(profile => profile.tools));
const issuers = new WeakMap<ProviderOrchestrationMcpMount, McpSessionRegistry>();

export function mountedDefinitions(mount: ProviderOrchestrationMcpMount) {
  return issuers.get(mount)?.resolveTools(mount);
}

export function mountedInstructions(mount: ProviderOrchestrationMcpMount) {
  return issuers.get(mount)?.resolveInstructions(mount);
}

export const MCP_PATH = "/mcp/orchestration";

export interface McpIdentity {
  readonly sessionKey: string;
  readonly threadId: string;
  readonly scope: McpScope;
  readonly instanceId: string;
  readonly providerSessionId?: string;
  readonly createdAt: number;
}

/** Owned by one Host. A credential cannot authorize calls before openSession returns. */
export class McpSessionRegistry {
  private readonly activeProfiles: typeof profiles;
  constructor(capture = false) { this.activeProfiles = capture ? profiles : defaultProfiles; }

  private readonly sessions = new Map<string, McpIdentity>();
  private readonly prefixes = new Map<string, string>();
  private readonly mounts = new Map<McpScope, PrepareMount>();
  endpointUrl = "";

  // Factory identity distinguishes both the registry and the requested role.
  mountFor(scope: McpScope): PrepareMount {
    const existing = this.mounts.get(scope);
    if (existing) return existing;
    const prepare: PrepareMount = (threadId, instanceId, resumeId) => {
      const credential = this.issue(threadId, instanceId, resumeId, scope);
      return {
        ...credential,
        canReuse: (request, providerSessionId) => {
          const live = this.lookup(credential.mount.bearerToken);
          return request === prepare && live?.scope === scope && live.threadId === threadId &&
            live.instanceId === instanceId && live.providerSessionId === providerSessionId;
        },
      };
    };
    this.mounts.set(scope, prepare);
    return prepare;
  }

  definitions(scope: McpScope) { return this.activeProfiles[scope].definitions; }

  resolveTools(mount: ProviderOrchestrationMcpMount) {
    const session = this.lookup(mount.bearerToken);
    if (session && issuers.get(mount) === this) return this.definitions(session.scope);
  }

  resolveInstructions(mount: ProviderOrchestrationMcpMount) {
    const session = this.lookup(mount.bearerToken);
    if (session && issuers.get(mount) === this) return this.activeProfiles[session.scope].instructions;
  }

  // Unknown names retain the protocol's role-specific error handling.
  excludes(scope: McpScope, name: string) {
    return knownTools.has(name) && !this.activeProfiles[scope].tools.some(tool => tool === name);
  }

  lookup(token: string) { return this.sessions.get(token); }
  revoke(token: string) { this.sessions.delete(token); }

  issue(threadId: string, instanceId: string, resumeId?: string, scope: keyof typeof profiles = "parent") {
    const { fingerprint, tools, instructions: prefix } = this.activeProfiles[scope];
    const key = (id: string) => JSON.stringify([threadId, instanceId, id]);
    const bearerToken = randomBytes(32).toString("base64url");
    const identity = { sessionKey: randomUUID(), threadId, scope, instanceId, createdAt: Date.now() };
    this.sessions.set(bearerToken, identity);
    const mount: ProviderOrchestrationMcpMount = {
      serverName: "workloom_orchestration", endpointUrl: this.endpointUrl, bearerToken, tools,
      instructionFingerprint: fingerprint,
      staticInstructions: resumeId && this.prefixes.get(key(resumeId)) === fingerprint ? "" : prefix,
    };
    issuers.set(mount, this);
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
