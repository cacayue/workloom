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
  attach: (target: MemberOutlet | null) => void;
} | null>(null);

export const RunReviewOutlet = createContext<HTMLDivElement | null | undefined>(undefined);

export const ReviewRun = createContext<string | null>(null);
