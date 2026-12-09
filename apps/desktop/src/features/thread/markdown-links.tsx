import { createContext, type ReactNode } from "react";
import { defaultUrlTransform } from "react-markdown";

export const MarkdownLinks = createContext({
  threadKey: "__draft__",
  transform: defaultUrlTransform,
  render: (href: string, children: ReactNode, _thread: string, _base?: string): ReactNode =>
    href ? <a href={href} rel="noreferrer noopener">{children}</a> : children,
});
