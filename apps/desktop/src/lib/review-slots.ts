import { createContext, type ReactNode } from "react";
export const ReviewQueue = createContext<ReactNode>(null);

export interface MemberOutlet {
  threadKey: string;
  node: HTMLDivElement;
  navigation: HTMLDivElement;
}

export const ReviewOutlet = createContext<{
  setMemberThread: (id: string | null) => void;
  target: MemberOutlet | null;
  attach: (target: Omit<MemberOutlet, "threadKey"> | null) => void;
  rememberReportTrigger?: (sourceThreadId: string, element: HTMLElement | null) => void;
  focusReportTrigger?: (sourceThreadId: string) => boolean;
} | null>(null);

export const RunReviewOutlet = createContext<{ threadKey: string; node: HTMLDivElement | null } | null>(null);

export function closeVisibleRunReview(threadKey: string): boolean {
  const close = document.querySelector<HTMLButtonElement>(
    `#thread-inspector-panel [data-review-owner="${CSS.escape(threadKey)}"] [data-insight-close]`,
  );
  if (!close?.checkVisibility()) return false;
  close.click();
  return true;
}

export const ReviewRun = createContext<string | null>(null);
