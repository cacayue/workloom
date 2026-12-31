import "./reply-typography.css";
import {
  computeRecordedFileLabels,
  formatPromptFragmentLabel,
  RecordedReferenceChip,
  RecordedReferences,
} from "./composer-review";
import { ReplySelection } from "./reply-selection";
import { ReplyEntry } from "./message-entry";
import { CanvasProse } from "./canvas-prose";
import { usePacedReply } from "./use-paced-reply";
import { Children, createContext, createElement, memo, useContext, useMemo, useState, type ReactNode } from "react";
import type { AttachmentRef, PromptFragment, ThreadHistoryMessage } from "@workloom/contracts";
import { getView } from "./thread-store";
import compileMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CollapsibleUserBubble } from "./assistant-turn-footer";
import { previewAttachment } from "./attachment-client";
import { MessageAttachments } from "./message-attachments";
import { SafeMarkdownImage } from "./safe-markdown-image";
import { ReadingFence, ReadingTable } from "./reply-reading";
import { CodeBlock } from "./code-block";
import { MermaidDiagram } from "./mermaid-diagram";
import { StaticHtmlCodeBlock } from "./rich-code-previews";
import { FenceCode } from "./fence-code";
import { MarkdownTable } from "./markdown-table";
import { InlineFileChip } from "./inline-file-chip";

import { createMarkdownSplitter } from "./markdown-stream-blocks";

import { decodeThreadLink } from "@workloom/contracts";
import { VerifiedThreadLink } from "./verified-thread-link";
import { MarkdownLinks } from "./markdown-links";
import { useReplyMeasurement, type ReplyIdentity } from "./use-reply-measurement";

const noFiles: readonly string[] = [];
type BodyProps = { readingId?: string | undefined; offset?: number; incomplete?: boolean; referenceInputId?: string | null | undefined; incremental?: boolean; added?: number; lead?: number; spread?: number; basePath?: string; reveal?: boolean; streaming?: boolean; text: string; threadId: string; files: readonly string[];
  reply?: ReplyIdentity | undefined; collapsed?: boolean };
const BodyContext = createContext<BodyProps>({ text: "", threadId: "", files: [] });
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// Keep stable keys as the tail moves. Earlier text stays selectable without a span per glyph.
function prose(tag: "p" | "li" | "strong" | "em" | "td" | "th") {
  const Tag = tag;
  return function StreamingProse({ node, children, ...props }: React.HTMLAttributes<HTMLElement> & ExtraProps) {
    const { streaming, text, added = 0, lead = 0, spread = 0 } = useContext(BodyContext);
    // Canvas text metrics omit CSS autospace. Keep mixed CJK runs in the native glyph path.
    if (tag === "p" && typeof children === "string" && text.trim() === children &&
      !(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(children) && /[\p{Script=Latin}\p{Number}]/u.test(children))) {
      return <CanvasProse text={children} added={streaming ? added : 0} />;
    }
    if (!streaming || (node?.position?.end.offset ?? 0) < text.length - 64)
      return <Tag {...props}>{children}</Tag>;
    return <Tag {...props}>{Children.map(children, child => {
      if (typeof child !== "string") return child;
      const segments = graphemes.segment(child);
      const start = segments.containing(Math.max(0, child.length - 48))?.index ?? 0;
      const tail = Array.from(graphemes.segment(child.slice(start)));
      const count = Math.min(added, tail.length);
      const step = count > 1 ? spread / (count - 1) : 0;
      return [child.slice(0, start), ...tail.map(({ segment, index }, i) =>
        <span key={start + index} data-stream-glyph="" style={{ transitionDelay: lead + Math.max(0, i - tail.length + count) * step + "ms" }}>{segment}</span>)];
    })}</Tag>;
  };
}

const components: Components = {
  td: prose("td"), th: prose("th"), p: prose("p"), li: prose("li"), strong: prose("strong"), em: prose("em"),
  a: function Link({ href, children }) {
    const { threadId, basePath, referenceInputId } = useContext(BodyContext);
    const links = useContext(MarkdownLinks);
    const source = href && decodeThreadLink(href);
    if (source) return <VerifiedThreadLink target={threadId || links.threadKey} source={source} inputId={referenceInputId} />;
    return links.render(href ?? "", children, threadId || links.threadKey, basePath);
  },
  img: function Image({ src, alt }) {
    const { threadId } = useContext(BodyContext);
    return <SafeMarkdownImage zoomable threadId={threadId} src={typeof src === "string" ? src : ""} alt={alt ?? ""} />;
  },
  pre: function Fence({ node, children }) {
    const { streaming, reveal, readingId, offset = 0, text, incomplete } = useContext(BodyContext);
    const code = node?.children[0];
    if (code?.type !== "element" || code.tagName !== "code") return <pre>{children}</pre>;
    const source = code.children.map(child => child.type === "text" ? child.value : "").join("").replace(/\n$/, "");
    const language = /(?:^| )language-(\S+)/.exec(String(code.properties.className ?? ""))?.[1];
    const start = node?.position?.start.offset ?? 0;
    const raw = text.slice(start, node?.position?.end.offset).trimEnd();
    const marker = /^(`{3,}|~{3,})/.exec(raw)?.[1];
    const end = raw.slice(raw.lastIndexOf("\n") + 1).trim();
    const closed = marker && raw.includes("\n") && end.startsWith(marker) && [...end].every(c => c === marker[0]);
    const partial = Boolean((streaming || incomplete) && !closed);
    if (readingId && (partial || reveal || !/^(mermaid|html?)$/i.test(language ?? "") || !source.trim())) {
      const identity = JSON.stringify([readingId, offset + start]);
      return <ReadingFence key={identity} identity={identity} source={source} language={language ?? ""} partial={partial} reveal={!!reveal} />;
    }
    if (language?.toLowerCase() === "mermaid" && !streaming && !reveal && source.trim()) return <MermaidDiagram key={source} source={source} />;
    if (!streaming && !reveal && /^(html|htm)$/i.test(language ?? "")) return <StaticHtmlCodeBlock source={source} />;
    return <CodeBlock {...(reveal && { expanded: true })} source={source} {...(language && { language })}>
      {visible => <FenceCode source={visible} language={language ?? ""} />}
    </CodeBlock>;
  },
  table: function Table({ node, children }) {
    const { text, readingId, streaming, incomplete } = useContext(BodyContext);
    const markdown = text.slice(node?.position?.start.offset, node?.position?.end.offset);
    if (readingId) {
      const rows = node?.children.filter(child => child.type === "element" && child.tagName === "tbody");
      const head = node?.children.find(child => child.type === "element" && child.tagName === "thead");
      const row = head?.type === "element" && head.children.find(child => child.type === "element");
      const columns = row && row.type === "element" ? row.children.filter(child => child.type === "element").length : 0;
      const count = rows?.[0]?.type === "element" ? rows[0].children.filter(child => child.type === "element").length : 0;
      return <ReadingTable markdown={markdown} dimensions={`${count} × ${columns}`} partial={!!(streaming || incomplete)}>{children}</ReadingTable>;
    }
    return <MarkdownTable markdown={markdown}>{children}</MarkdownTable>;
  },
  code: function InlineCode({ children }) {
    const links = useContext(MarkdownLinks);
    const { files, threadId } = useContext(BodyContext);
    return typeof children === "string" ? <InlineFileChip raw={children} files={files} {...(links.open && { onOpen: (path: string, line?: number) => links.open?.(path, threadId || links.threadKey, line) })} /> : <code>{children}</code>;
  },
  h1: "h2", h2: "h3", h3: "h4", h4: "h5", h5: "h6",
};
// Settled prose needs native elements only; interactive links and code still resolve in context.
const settledComponents: Components = {
  ...components, td: "td", th: "th", p: "p", li: "li", strong: "strong", em: "em",
};
// The synchronous react-markdown renderer produces a tree of context consumers, not resolved links.
// Keep it only for the lifetime of this exact history page and URL policy.
const compiled = new WeakMap<object, { transform: (url: string) => string; blocks: Map<string, ReactNode> }>();
function renderBlock(props: BodyProps, transform: (url: string) => string) {
  // A hash or hyphen inside a word is literal. Leave headings, lists, links,
  // line breaks and all other Markdown syntax to the full parser.
  if (!props.streaming && /^[a-zA-Z0-9\u0080-\uFFFF][a-zA-Z0-9 #\u0080-\uFFFF-]*$/.test(props.text) &&
      props.text === props.text.trim()) return <p>{props.text}</p>;
  const history = !props.streaming && getView(props.threadId)?.snapshot.history;
  let page = history ? compiled.get(history) : undefined;
  if (history && page?.transform !== transform) {
    page = { transform, blocks: new Map() };
    compiled.set(history, page);
  }
  const cached = page?.blocks.get(props.text);
  if (cached) return cached;
  // Keep ordinary paragraph boundaries without building an AST for each line of a long log.
  const paragraphs = !props.streaming && props.text.includes("\n\n") && props.text.trimEnd().split("\n\n");
  const tree = paragraphs && paragraphs.every(line => /^[a-zA-Z0-9\u0080-\uFFFF][a-zA-Z0-9 \u0080-\uFFFF-]*$/.test(line))
    ? paragraphs.map((line, index) => <p key={index}>{line}</p>)
    : compileMarkdown({ children: props.text, components: props.streaming ? components : settledComponents, skipHtml: true, remarkPlugins: [remarkGfm],
    urlTransform: (url, key) => key === "href" && decodeThreadLink(url) ? url : transform(url) });
  if (page && page.blocks.size < 512) page.blocks.set(props.text, tree);
  return tree;
}

export const MessageMarkdown = memo(function MarkdownBlock(props: BodyProps) {
  const links = useContext(MarkdownLinks);
  return <BodyContext.Provider value={props}><div data-i18n-preserve className="space-y-2 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3
    [&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_code]:text-[0.92em]
    [&_h2]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
    {renderBlock(props, links.transform)}
  </div></BodyContext.Provider>;
}, (a, b) => a.readingId === b.readingId && a.offset === b.offset && a.incomplete === b.incomplete && a.referenceInputId === b.referenceInputId && a.basePath === b.basePath && a.text === b.text && a.streaming === b.streaming && a.reveal === b.reveal && a.threadId === b.threadId &&
  (a.files === b.files || a.files.length === b.files.length && a.files.every((f, i) => f === b.files[i])));

function MessageBody(props: BodyProps) {
  return props.incremental ? <StreamingBody {...props} /> : <RecordedBody {...props} />;
}

function RecordedBody({ readingId, incomplete, text, threadId, referenceInputId, files, reveal, reply, collapsed, assistant = true }: BodyProps & { assistant?: boolean }) {
  // Parse a confirmed document once. Only a growing reply needs incremental block boundaries.
  const body = useReplyMeasurement(threadId, reply, !!collapsed, text);
  return <div ref={body} className={assistant ? "reply-prose reading-v1" : "space-y-2"}>
    <MessageMarkdown readingId={readingId} incomplete={!!incomplete} text={text} threadId={threadId} referenceInputId={referenceInputId} files={files} reveal={!!reveal} streaming={false} />
  </div>;
}

function StreamingBody({ readingId, incomplete, text: source, streaming, threadId, files, reveal, reply, collapsed }: BodyProps) {
  const { text, growing, added, lead, spread } = usePacedReply(source, !!streaming && !reveal && reply?.delivery !== "snapshot");
  const [split] = useState(createMarkdownSplitter);
  const parts = useMemo(() => split(text), [split, text]);
  const body = useReplyMeasurement(threadId, reply, !!collapsed, text);
  const starts = [0];
  for (const block of parts.blocks) starts.push(starts.at(-1)! + block.length);
  return <ReplySelection body={body} growing={growing}>{parts.blocks.map((block, index) => {
    const start = starts[index]!;
    const last = index === parts.blocks.length - 1;
    return <MessageMarkdown key={index} readingId={readingId} offset={start} incomplete={!!incomplete && last} added={added} lead={lead} spread={spread} reveal={!!reveal} text={block} threadId={threadId} files={files} streaming={!!streaming && last} />;
  })}</ReplySelection>;
}

type ReplyActions = (collapse?: ReactNode) => ReactNode;

type ReplyFooter = { actions?: ReplyActions; inlineFold?: boolean };

function AssistantBody({ footer, ...props }: BodyProps & { long: boolean; footer: ReplyFooter | undefined }) {
  // V3.1 keeps assistant answer bodies permanently uncollapsed while preserving
  // the streaming block tree across settlement for smooth incremental rendering.
  const [incremental, setIncremental] = useState(!!props.streaming);
  if (props.streaming && !incremental) setIncremental(true);
  return <><MessageBody {...props} incremental={incremental} />{footer?.actions?.()}</>;
}

function RecordedMarkdown({ parts, threadId, files, reveal }: {
  parts: readonly PromptFragment[];
  threadId: string;
  files: readonly string[];
  reveal: boolean;
}) {
  const links = useContext(MarkdownLinks);
  const content = useMemo(() => {
    const needsMarkdown = parts.some(part =>
      part.kind === "text" && /[*_`~#[\]()<>\\|]|https?:\/\/|www\.|\n\n|^\s*(?:[-*+]\s|\d+\.\s|>)/m.test(part.text),
    );
    if (!needsMarkdown) return <RecordedReferences parts={parts} />;

    const fileLabels = computeRecordedFileLabels(parts);
    const crewLabels = new Set(parts.flatMap(part => part.kind === "crew" && part.label ? [part.label] : []));
    const rawText = parts.map(part => part.kind === "text" ? part.text : "").join("");
    let prefix = "\uE000WLREF";
    while (rawText.includes(prefix)) prefix += "X";
    let suffix = "\uE001";
    while (rawText.includes(suffix)) suffix += "\uE001";
    const matchPattern = new RegExp(`${prefix}(\\d+)${suffix}`, "g");
    const combined = parts.map((part, index) => part.kind === "text" ? part.text : `${prefix}${index}${suffix}`).join("");

    const restoreText = (value: string) => value.replace(matchPattern, (_, rawIndex: string) => {
      const part = parts[Number(rawIndex)];
      return part ? formatPromptFragmentLabel(part, fileLabels) : "";
    });
    const restoreNodes = (children: ReactNode): ReactNode => Children.map(children, child => {
      if (typeof child !== "string" || !child.includes(prefix)) return child;
      const out: ReactNode[] = [];
      let cursor = 0;
      matchPattern.lastIndex = 0;
      for (let match = matchPattern.exec(child); match; match = matchPattern.exec(child)) {
        if (match.index > cursor) out.push(child.slice(cursor, match.index));
        const idx = Number(match[1]);
        const part = parts[idx];
        if (part && part.kind !== "text") {
          out.push(<RecordedReferenceChip key={`ref-${idx}-${match.index}`} part={part} fileLabels={fileLabels} crewLabels={crewLabels} />);
        }
        cursor = match.index + match[0].length;
      }
      if (cursor < child.length) out.push(child.slice(cursor));
      return out.length === 1 ? out[0] : out;
    });
    const wrap = <K extends "p" | "li" | "strong" | "em" | "del" | "blockquote" | "td" | "th" | "h2" | "h3" | "h4" | "h5" | "h6">(Tag: K) =>
      function RecordedProse({ node: _node, children, ...rest }: React.HTMLAttributes<HTMLElement> & ExtraProps) {
        return createElement(Tag, rest, restoreNodes(children));
      };

    const recordedComponents: Components = {
      ...settledComponents,
      p: function RecordedP({ node: _node, children, ...rest }) {
        return <p data-i18n-preserve {...rest}>{restoreNodes(children)}</p>;
      },
      li: wrap("li"),
      strong: wrap("strong"),
      em: wrap("em"),
      del: wrap("del"),
      blockquote: wrap("blockquote"),
      td: wrap("td"),
      th: wrap("th"),
      h1: wrap("h2"),
      h2: wrap("h3"),
      h3: wrap("h4"),
      h4: wrap("h5"),
      h5: wrap("h6"),
      h6: wrap("h6"),
      a: function RecordedLink({ href, children }) {
        const cleanHref = href ? restoreText(href) : "";
        return links.render(cleanHref, restoreNodes(children), threadId || links.threadKey, undefined);
      },
      code: function RecordedInlineCode({ children }) {
        if (typeof children !== "string") return <code>{restoreNodes(children)}</code>;
        const clean = restoreText(children);
        return <InlineFileChip raw={clean} files={files} {...(links.open && { onOpen: (path: string, line?: number) => links.open?.(path, threadId || links.threadKey, line) })} />;
      },
      pre: function RecordedFence({ node, children }) {
        const code = node?.children[0];
        if (code?.type !== "element" || code.tagName !== "code") return <pre>{restoreNodes(children)}</pre>;
        const source = restoreText(code.children.map(child => child.type === "text" ? child.value : "").join("").replace(/\n$/, ""));
        const language = /(?:^| )language-(\S+)/.exec(String(code.properties.className ?? ""))?.[1];
        if (language?.toLowerCase() === "mermaid" && !reveal && source.trim()) return <MermaidDiagram key={source} source={source} />;
        if (!reveal && /^(html|htm)$/i.test(language ?? "")) return <StaticHtmlCodeBlock source={source} />;
        return <CodeBlock {...(reveal && { expanded: true })} source={source} {...(language && { language })}>
          {visible => <FenceCode source={visible} language={language ?? ""} />}
        </CodeBlock>;
      },
      table: function RecordedTable({ node, children }) {
        const slice = combined.slice(node?.position?.start.offset, node?.position?.end.offset);
        return <MarkdownTable markdown={restoreText(slice)}>{children}</MarkdownTable>;
      },
    };

    return compileMarkdown({
      children: combined,
      components: recordedComponents,
      skipHtml: true,
      remarkPlugins: [remarkGfm],
      urlTransform: (url, key) => key === "href" && decodeThreadLink(url) ? url : links.transform(url),
    });
  }, [parts, links, threadId, files, reveal]);

  return <div data-i18n-preserve className="space-y-2 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3
    [&_code]:rounded-sm [&_code]:bg-subtle [&_code]:px-1 [&_code]:font-mono-code [&_code]:text-[0.92em]
    [&_h2]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
    {content}
  </div>;
}

export type DisplayMessage = Pick<ThreadHistoryMessage, "messageId" | "role" | "text" | "stage" | "revision" | "complete"> & {
  streaming?: boolean;
  delivery?: ReplyIdentity["delivery"];
  source?: ThreadHistoryMessage["source"] | undefined;
  instance: string;
  entryId?: string;
  referenceInputId?: string | null;
  attachments?: readonly AttachmentRef[];
  threadId?: string;
  promptFragments?: readonly PromptFragment[] | undefined;
};

export function userMessageBubble(message: DisplayMessage, files: readonly string[] = noFiles, reveal = false) {
  const { messageId, entryId, referenceInputId, instance, text, attachments, streaming = false, threadId = "", promptFragments } = message;
  const key = `${instance}:${messageId}`;
  const hasRecordedFragments = !!promptFragments?.length;
  const body = hasRecordedFragments
    ? <RecordedMarkdown parts={promptFragments} threadId={threadId} files={files} reveal={reveal} />
    : <RecordedBody reveal={reveal} streaming={streaming} text={text} threadId={threadId} files={files} referenceInputId={referenceInputId} assistant={false} />;
  return {
    key,
    bubbleProps: {
      entryId: entryId ?? "user-message:" + key,
      ...(!hasRecordedFragments && { source: text }),
      history: getView(threadId)?.snapshot.history,
      messageId: key,
      reveal,
      attachments: !!attachments?.length && <MessageAttachments items={attachments.map(previewAttachment)} />,
    },
    body,
  };
}

export function renderMessage(message: DisplayMessage, files: readonly string[] = noFiles, modelName?: string, reveal = false, reply?: ReplyIdentity, footer?: ReplyFooter) {
  const { messageId, instance, role, text, streaming = false, threadId = "" } = message;
  const key = `${instance}:${messageId}`;
  if (role === "user") {
    const { bubbleProps, body } = userMessageBubble(message, files, reveal);
    return <CollapsibleUserBubble {...bubbleProps} key={key}>{body}</CollapsibleUserBubble>;
  }
  const long = text.length > 2000 || text.split("\n", 25).length >= 25;
  const body = <AssistantBody readingId={JSON.stringify([threadId, key])} incomplete={message.complete === false} reveal={reveal} streaming={streaming} text={text} threadId={threadId} files={files} reply={reply} long={long} footer={footer} />;
  return <ReplyEntry identity={"reply:" + key} key={key} className="motion-enter min-w-0 space-y-1.5">
    {modelName && <p className="font-mono-code text-meta text-secondary">{modelName}</p>}
    {body}
  </ReplyEntry>;
}
