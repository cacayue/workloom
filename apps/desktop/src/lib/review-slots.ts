import { createContext, type ReactNode } from "react";
import type { ThreadToolCall } from "@workloom/contracts";

export interface ProcessProps {
  calls: ThreadToolCall[];
  running: boolean;
  elapsed: ReactNode;
  reveal: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}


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

export const ReviewRun = createContext<string | null>(null);
