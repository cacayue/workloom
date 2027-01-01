import { createContext, useContext } from "react";
import type { CitationFragment } from "@workloom/contracts";
import type { CitationBodyEntry } from "./citation-anchor";
import type { CitationCardStatus } from "./citation-primitives";

export type CitationFeedback = {
  readonly status: CitationCardStatus;
  readonly message?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
};

export interface CitationRuntimeContextValue {
  readonly enabled: boolean;
  readonly supported: boolean;
  readonly readOnly: boolean;
  readonly activeCitationId?: string | undefined;
  readonly feedbackById: Readonly<Record<string, CitationFeedback>>;
  readonly locateCitation: (fragment: CitationFragment, trigger: HTMLButtonElement | null) => void;
  readonly registerBody: (key: string, entry: CitationBodyEntry) => void;
  readonly unregisterBody: (key: string) => void;
}

const noop = () => {};

export const CitationRuntimeContext = createContext<CitationRuntimeContextValue>({
  enabled: false,
  supported: false,
  readOnly: true,
  feedbackById: {},
  locateCitation: noop,
  registerBody: noop,
  unregisterBody: noop,
});

export function useCitationRuntime() {
  return useContext(CitationRuntimeContext);
}
