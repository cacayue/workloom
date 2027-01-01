import { create } from "zustand";
import type { ThreadInput } from "./draft-store";

export type RewindNotice =
  | { readonly kind: "unknown"; readonly saved: boolean; readonly sourceInputId: string }
  | { readonly kind: "saved"; readonly sourceInputId: string }
  | { readonly kind: "files_failed"; readonly saved: boolean; readonly sourceInputId?: string | undefined };

type RewindBlockerToken = "sending" | "unknown" | `retry:${string}`;

interface DraftsReveal {
  readonly sourceInputId?: string | undefined;
  readonly token: number;
}

interface RewindFeedbackState {
  notices: Record<string, RewindNotice | undefined>;
  inFlightSends: Record<string, number>;
  draftsReveal: Record<string, DraftsReveal | undefined>;
}

let revealSeq = 0;

const useRewindFeedbackStore = create<RewindFeedbackState>(() => ({
  notices: {},
  inFlightSends: {},
  draftsReveal: {},
}));

export const useRewindNotice = (threadId: string | undefined) =>
  useRewindFeedbackStore(state => threadId ? state.notices[threadId] : undefined);

export const useInFlightSend = (threadId: string | undefined) =>
  useRewindFeedbackStore(state => threadId ? (state.inFlightSends[threadId] ?? 0) > 0 : false);

export const useDraftsReveal = (threadId: string | undefined) =>
  useRewindFeedbackStore(state => threadId ? state.draftsReveal[threadId] : undefined);

export function getInFlightSendCount(threadId: string): number {
  return useRewindFeedbackStore.getState().inFlightSends[threadId] ?? 0;
}

export function beginInFlightSend(threadId: string) {
  useRewindFeedbackStore.setState(state => ({
    inFlightSends: { ...state.inFlightSends, [threadId]: (state.inFlightSends[threadId] ?? 0) + 1 },
  }));
}

export function endInFlightSend(threadId: string) {
  useRewindFeedbackStore.setState(state => {
    const nextCount = (state.inFlightSends[threadId] ?? 0) - 1;
    const inFlightSends = { ...state.inFlightSends };
    if (nextCount > 0) inFlightSends[threadId] = nextCount;
    else delete inFlightSends[threadId];
    return { inFlightSends };
  });
}

export function setRewindNotice(threadId: string, notice: RewindNotice) {
  useRewindFeedbackStore.setState(state => ({
    notices: { ...state.notices, [threadId]: notice },
  }));
}

export function clearRewindNotice(threadId: string) {
  useRewindFeedbackStore.setState(state => {
    if (!state.notices[threadId]) return state;
    const notices = { ...state.notices };
    delete notices[threadId];
    return { notices };
  });
}

export function onRewindDraftRecovered(threadId: string, sourceInputId?: string) {
  const current = useRewindFeedbackStore.getState().notices[threadId];
  if (!current || !sourceInputId || current.sourceInputId !== sourceInputId) return;
  if (current.kind === "saved") clearRewindNotice(threadId);
  else if (current.saved) setRewindNotice(threadId, { ...current, saved: false });
}

export function openSavedDrafts(threadId: string, sourceInputId?: string) {
  const token = ++revealSeq;
  useRewindFeedbackStore.setState(state => ({
    draftsReveal: { ...state.draftsReveal, [threadId]: { sourceInputId, token } },
  }));
}

export function getRewindBlockerToken(draft: ThreadInput | undefined, inFlightCount: number): RewindBlockerToken | undefined {
  if (inFlightCount > 0) return "sending";
  if (draft?.pendingCommand || draft?.commandId) return "unknown";
  const retryIds = draft?.pendingRetries ? Object.keys(draft.pendingRetries) : [];
  if (retryIds.length > 0) return `retry:${retryIds[0]!}`;
  if (draft?.pendingMessage || draft?.acceptedRun) return "sending";
  return undefined;
}

export function locateRetryEntry(inputId: string): boolean {
  const escaped = CSS.escape(inputId);
  const section = document.querySelector<HTMLElement>(`[data-input-id="${escaped}"]`);
  if (!section) return false;
  const target = section.querySelector<HTMLElement>(`[data-retry-input="${escaped}"]`) ?? section;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  target.focus({ preventScroll: true });
  return true;
}
