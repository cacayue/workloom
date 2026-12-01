import type { RuntimeMode } from "./provider-policy.ts";

export type ProviderSessionId = string;
export type ProviderThreadId = string;
export type ProviderTurnId = string;
export type RuntimeRequestId = string;
export type ProviderInteractionMode = "default" | "plan";
export interface ProviderCapabilities {
  readonly supportsResume: boolean;
  readonly supportsInterrupt: boolean;
  readonly supportsSteer: boolean;
  readonly supportsRollback: boolean;
  readonly supportsFork: boolean;
  readonly supportsModelSelection: boolean;
  readonly supportsUnload: boolean;
  readonly supportsEventSubscription: boolean;
  readonly supportedRuntimeModes: readonly RuntimeMode[];
}

export type ProviderApprovalDecision =
  | "accept"
  | "acceptForSession"
  | "acceptAlways"
  | "decline"
  | "cancel";

export type ProviderUserInputOption = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
};

export type ProviderUserInputQuestion = {
  readonly id: string;
  readonly prompt: string;
  readonly header?: string;
  readonly options?: readonly ProviderUserInputOption[];
  readonly multiSelect?: boolean;
  readonly allowCustomInput?: boolean;
  readonly isSecret?: boolean;
};

export type ProviderUserInputAnswers = Readonly<Record<string, string | readonly string[]>>;

export type RuntimeRequest = {
  readonly id: RuntimeRequestId;
  readonly providerSessionId: ProviderSessionId;
  readonly providerTurnId: ProviderTurnId | null;
  readonly status: "pending" | "resolved" | "expired" | "cancelled";
} & (
  | {
      readonly kind: "approval";
      readonly prompt: string;
      readonly allowedDecisions: readonly ProviderApprovalDecision[];
    }
  | {
      readonly kind: "user_input";
      readonly questions: readonly ProviderUserInputQuestion[];
    }
);