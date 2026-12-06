import { createContext, useContext } from "react";
import type { AttachmentRef, ThreadHistoryMessage } from "@workloom/contracts";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/cn";
import { previewAttachment } from "./attachment-client";
import { MessageAttachments } from "./message-attachments";
import { SafeMarkdownImage } from "./safe-markdown-image";
import { CodeBlock, MessageOutput } from "./code-block";
import { MermaidDiagram } from "./mermaid-diagram";
import { StaticHtmlCodeBlock } from "./rich-code-previews";
import { FenceCode } from "./fence-code";
import { MarkdownTable } from "./markdown-table";
import { InlineFileChip } from "./inline-file-chip";

type BodyProps = { streaming?: boolean; text: string; threadId: string; files: readonly string[] };
const BodyContext = createContext<BodyProps>({ text: "", threadId: "", files: [] });
const components: Components = {
  img: function Image({ src, alt }) {
    return <SafeMarkdownImage threadId={useContext(BodyContext).threadId} src={typeof src === "string" ? src : ""} alt={alt ?? ""} />;
  },
  pre: function Fence({ node, children }) {
    const { streaming } = useContext(BodyContext);
    const code = node?.children[0];
    if (code?.type !== "element" || code.tagName !== "code") return <pre>{children}</pre>;
    const source = code.children.map(child => child.type === "text" ? child.value : "").join("").replace(/\n$/, "");
    const language = /(?:^| )language-(\S+)/.exec(String(code.properties.className ?? ""))?.[1];
    if (language?.toLowerCase() === "mermaid" && !streaming && source.trim()) return <MermaidDiagram key={source} source={source} />;
    if (!streaming && /^(html|htm)$/i.test(language ?? "")) return <StaticHtmlCodeBlock source={source} />;
    return <CodeBlock source={source} {...(language && { language })}>
      {visible => <FenceCode source={visible} language={language ?? ""} />}
    </CodeBlock>;
  },
  table: function Table({ node, children }) {
    const { text } = useContext(BodyContext);
    return <MarkdownTable markdown={text.slice(node?.position?.start.offset, node?.position?.end.offset)}>{children}</MarkdownTable>;
  },
  code: function InlineCode({ children }) {
    const { files } = useContext(BodyContext);
    return typeof children === "string" ? <InlineFileChip raw={children} files={files} /> : <code>{children}</code>;
  },
  h1: "h2", h2: "h3", h3: "h4", h4: "h5", h5: "h6",
};
function MessageBody(props: BodyProps) {
  return <BodyContext.Provider value={props}><div data-i18n-preserve className="space-y-2 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3
    [&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_code]:text-[0.92em]
    [&_h2]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
    <Markdown components={components} skipHtml remarkPlugins={[remarkGfm]}>{props.text}</Markdown>
  </div></BodyContext.Provider>;
}

export type DisplayMessage = Pick<ThreadHistoryMessage, "messageId" | "role" | "text"> & { streaming?: boolean; instance: string; attachments?: readonly AttachmentRef[]; threadId?: string };

export function renderMessage({ messageId, instance, role, text, attachments, streaming = false, threadId = "" }: DisplayMessage, files: readonly string[] = [], expansion?: { expanded: Record<string, boolean>; change: (key: string, value: boolean) => void }, modelName?: string) {
  const key = JSON.stringify([threadId, instance, messageId]);
  const body = <MessageBody streaming={streaming} text={text} threadId={threadId} files={files} />;
  const lines = text.split("\n", 25);
  const preview = text.length > 2400 || lines.length > 24 ? <p data-i18n-preserve className="whitespace-pre-wrap">{lines.slice(0, 6).join("\n").slice(0, 480)}…</p> : undefined;
  return <div key={`${instance}:${messageId}`} className={cn("motion-enter", role === "user" ? "ml-auto w-fit max-w-[80%] rounded-xl bg-subtle px-3 py-2" : "space-y-1.5")}>
    {role === "assistant" && modelName && <p className="font-mono-code text-[11px] text-secondary">{modelName}</p>}
    {role === "assistant" && expansion ? <MessageOutput markdown={text} preview={preview} expanded={!!expansion.expanded[key]} onExpandedChange={value => expansion.change(key, value)}>{body}</MessageOutput> : body}
    {role === "user" && !!attachments?.length && <MessageAttachments items={attachments.map(previewAttachment)} />}
  </div>;
}
