import type { ModelSelection, ProviderLogin, ProviderLoginState, ServerProvider, ProviderDriverKind, ProviderInstanceId } from "@workloom/contracts";
import type { ManagedServerProvider } from "./snapshot.ts";
import type { ProviderAdapter } from "../session/provider-adapter.ts";


export interface ProviderContinuationIdentity {
  readonly driverKind: ProviderDriverKind;
  readonly continuationKey: string;
}

export function defaultProviderContinuationIdentity(input: {
  readonly driverKind: ProviderDriverKind;
  readonly instanceId: ProviderInstanceId;
}): ProviderContinuationIdentity {
  return {
    driverKind: input.driverKind,
    continuationKey: `${input.driverKind}:instance:${input.instanceId}`,
  };
}

export interface ProviderInstance {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly continuationIdentity: ProviderContinuationIdentity;
  readonly displayName: string | undefined;
  readonly accentColor?: string | undefined;
  readonly enabled: boolean;
  readonly snapshot: ManagedServerProvider;
  readonly login?: (input: ProviderLogin) => Promise<ProviderLoginState>;
  readonly workspaceSkills?: (cwd: string) => Promise<ServerProvider["skills"]>;
  readonly generateThreadTitle?: (selection: ModelSelection, prompt: string, signal: AbortSignal) => Promise<string>;
  readonly generateConfiguration?: (selection: ModelSelection, prompt: string, signal: AbortSignal, onDelta?: (text: string) => void) => Promise<string>;
  readonly executeCommand?: (cwd: string, name: string, signal: AbortSignal) => Promise<string>;
  readonly adapter: ProviderAdapter;
}
