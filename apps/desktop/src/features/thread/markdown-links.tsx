import type { ThreadSummary } from "@workloom/contracts";
import { createContext, type ReactNode } from "react";
import { defaultUrlTransform } from "react-markdown";

const defaults = {
  open: undefined as ((path: string, threadId: string, line?: number, source?: boolean) => void) | undefined,
  openThread: undefined as ((id: string) => void) | undefined,
  threadKey: "__draft__",
  transform: defaultUrlTransform,
  render: (href: string, children: ReactNode, _thread: string, _base?: string): ReactNode =>
    href ? <a href={href} rel="noreferrer noopener">{children}</a> : children,
};

export const MarkdownLinks = createContext<typeof defaults & {
  canOpenHtml?: (threadId: string) => boolean;
  composerSource?: (id: string) => { title: string; name: string | undefined; sameProject: boolean } | undefined;
  binding?: (threadId: string) => Pick<ThreadSummary, "projectId" | "worktreeId"> | undefined;
  projectHint?: (threadId: string) => string | undefined;
}>(defaults);
