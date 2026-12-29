import type { ProviderOrchestrationMcpMount } from "@workloom/provider-core";

export interface SessionMount {
  readonly mount: ProviderOrchestrationMcpMount;
  bind(providerSessionId: string): void;
  remember(providerThreadId: string): void;
  canReuse(request: PrepareMount, providerSessionId: string): boolean;
  revoke(): void;
}

export type PrepareMount = (threadId: string, instanceId: string, resumeId?: string) => SessionMount;
export type SelectMount = (role: "board" | "root" | "parent") => PrepareMount;
