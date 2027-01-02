import { createContext } from "react";

export type ReferenceValidationStatus =
  | "unchecked"
  | "checking"
  | "paused"
  | "failed"
  | "workspace_failed"
  | "isolated"
  | "ready";

export interface ReferenceScopeValue {
  readonly enabled: boolean;
  readonly status: ReferenceValidationStatus;
  readonly fileStatus: ReferenceValidationStatus;
  readonly retryReference?: ((value: string) => Promise<boolean>) | undefined;
  readonly invalidReferences?: readonly string[];
  readonly invalidFiles: readonly string[] | undefined;
  readonly invalidSkillKeys: readonly string[] | undefined;
  readonly projectId: string | undefined;
  readonly slot: string | null | undefined;
  readonly cwd: string | undefined;
  readonly scopeKey: string;
  readonly retrying?: boolean | undefined;
  readonly onRetry?: (() => void) | undefined;
}

export function skillChipKey(name: string, skillPath?: string | null): string {
  return `${name}\0${skillPath ?? ""}`;
}

export const ReferenceScope = createContext<ReferenceScopeValue | null>(null);
