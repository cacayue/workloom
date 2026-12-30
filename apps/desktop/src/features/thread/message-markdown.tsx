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
import { useThreadSettings } from "./thread-settings";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { Children, createContext, createElement, memo, useContext, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AttachmentRef, PromptFragment, ThreadHistoryMessage } from "@workloom/contracts";
import { getView } from "./thread-store";
import compileMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CollapsibleUserBubble } from "./assistant-turn-footer";
import { previewAttachment } from "./attachment-client";
import { MessageAttachments } from "./message-attachments";
import { SafeMarkdownImage } from "./safe-markdown-image";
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
type BodyProps = { referenceInputId?: string | null | undefined; incremental?: boolean; added?: number; lead?: number; spread?: number; basePath?: string; reveal?: boolean; streaming?: boolean; text: string; threadId: string; files: readonly string[];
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
    const { streaming, reveal } = useContext(BodyContext);
    const code = node?.children[0];
    if (code?.type !== "element" || code.tagName !== "code") return <pre>{children}</pre>;
    const source = code.children.map(child => child.type === "text" ? child.value : "").join("").replace(/\n$/, "");
    const language = /(?:^| )language-(\S+)/.exec(String(code.properties.className ?? ""))?.[1];
    if (language?.toLowerCase() === "mermaid" && !streaming && !reveal && source.trim()) return <MermaidDiagram key={source} source={source} />;
    if (!streaming && !reveal && /^(html|htm)$/i.test(language ?? "")) return <StaticHtmlCodeBlock source={source} />;
    return <CodeBlock {...(reveal && { expanded: true })} source={source} {...(language && { language })}>
      {visible => <FenceCode source={visible} language={language ?? ""} />}
    </CodeBlock>;
  },
  table: function Table({ node, children }) {
    const { text } = useContext(BodyContext);
    return <MarkdownTable markdown={text.slice(node?.position?.start.offset, node?.position?.end.offset)}>{children}</MarkdownTable>;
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
}, (a, b) => a.referenceInputId === b.referenceInputId && a.basePath === b.basePath && a.text === b.text && a.streaming === b.streaming && a.reveal === b.reveal && a.threadId === b.threadId &&
  (a.files === b.files || a.files.length === b.files.length && a.files.every((f, i) => f === b.files[i])));

function MessageBody(props: BodyProps) {
  return props.incremental ? <StreamingBody {...props} /> : <RecordedBody {...props} />;
}

function RecordedBody({ text, threadId, referenceInputId, files, reveal, reply, collapsed, assistant = true }: BodyProps & { assistant?: boolean }) {
  // Parse a confirmed document once. Only a growing reply needs incremental block boundaries.
  const body = useReplyMeasurement(threadId, reply, !!collapsed, text);
  return <div ref={body} className={assistant ? "reply-prose reading-v1" : "space-y-2"}>
    <MessageMarkdown text={text} threadId={threadId} referenceInputId={referenceInputId} files={files} reveal={!!reveal} streaming={false} />
  </div>;
}

function StreamingBody({ text: source, streaming, threadId, files, reveal, reply, collapsed }: BodyProps) {
  const { text, growing, added, lead, spread } = usePacedReply(source, !!streaming && !reveal && reply?.delivery !== "snapshot");
  const [split] = useState(createMarkdownSplitter);
  const parts = useMemo(() => split(text), [split, text]);
  const body = useReplyMeasurement(threadId, reply, !!collapsed, text);
  return <ReplySelection body={body} growing={growing}>{parts.blocks.map((block, index) =>
    <MessageMarkdown key={index} added={added} lead={lead} spread={spread} reveal={!!reveal} text={block} threadId={threadId} files={files} streaming={!!streaming && index === parts.blocks.length - 1} />)}</ReplySelection>;
}

function LongReply(props: BodyProps & { long: boolean }) {
  const collapse = useThreadSettings()?.workbench.collapseLongReplies;
  const [manual, setManual] = useState<boolean>();
  const open = !props.long || props.reveal || (manual ?? !collapse);
  const { t } = useTranslation("workbench");
  return <><div className={open ? "" : "max-h-64 overflow-hidden"}><MessageBody {...props} collapsed={!open} /></div>
    {props.long && <Button native size="xs" aria-expanded={open} onClick={() => setManual(!open)}>{t(open ? "streamLess" : "streamMore")}</Button>}</>;
}

type ReplyActions = (collapse?: ReactNode) => ReactNode;

type ReplyFooter = { actions?: ReplyActions; inlineFold?: boolean };

function AssistantBody({ footer, long, ...props }: BodyProps & { long: boolean; footer: ReplyFooter | undefined }) {
  // Keep the live block tree through confirmation. Cold history still parses
  // once and short recorded messages pay no disclosure or animation cost.
  const [incremental, setIncremental] = useState(!!props.streaming);
  if (props.streaming && !incremental) setIncremental(true);
  if (!incremental && !long) return <><RecordedBody {...props} />{footer?.actions?.()}</>;
  return footer ? <FoldedReply {...props} {...footer} long={long} incremental={incremental} />
    : <LongReply {...props} long={long} incremental={incremental} />;
}

function FoldedReply({ actions, inlineFold, ...props }: BodyProps & ReplyFooter & { long: boolean }) {
  const collapse = useThreadSettings()?.workbench.collapseLongReplies;
  const [manual, setManual] = useState<boolean>();
  const open = !props.long || props.reveal || (manual ?? !collapse);
  const { t } = useTranslation("workbench");
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const transfer = useRef(false);
  useLayoutEffect(() => {
    if (!transfer.current) return;
    transfer.current = false;
    if (open) body.current?.focus({ preventScroll: true });
    else {
      expand.current?.focus({ preventScroll: true });
      body.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
      expand.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [open]);
  function toggle() {
    transfer.current = true;
    setManual(!open);
  }
  const foldLabel = t(open ? "replyCollapseBody" : "replyExpandBody");
  const fold = props.long && !props.reveal && <Button native ref={open ? undefined : expand} size="xs" variant="ghost"
    className={open && !inlineFold ? "ml-auto min-h-8 shrink-0" : "min-h-8 shrink-0 px-1.5 @max-[280px]/turn-footer:px-1"}
    aria-label={inlineFold ? foldLabel : undefined} aria-expanded={open} aria-controls={id} onClick={toggle}>
    {inlineFold ? <>
      <span className="@max-[400px]/turn-footer:hidden">{foldLabel}</span>
      <span className="hidden @max-[400px]/turn-footer:inline">{t(open ? "streamLess" : "streamMore")}</span>
    </> : foldLabel}
  </Button>;
  return <>
    <div className={open ? "" : "border-b border-hairline pb-1"}>
      <div id={id} ref={body} tabIndex={-1} inert={!open} className={open ? "" : "max-h-64 overflow-hidden"}>
        <MessageBody {...props} collapsed={!open} />
      </div>
    </div>
    {!inlineFold && !open && fold}
    {actions ? actions(props.long && (inlineFold || open) ? fold : undefined) : open && fold}
  </>;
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
  const body = <AssistantBody reveal={reveal} streaming={streaming} text={text} threadId={threadId} files={files} reply={reply} long={long} footer={footer} />;
  return <ReplyEntry identity={"reply:" + key} key={key} className="motion-enter min-w-0 space-y-1.5">
    {modelName && <p className="font-mono-code text-meta text-secondary">{modelName}</p>}
    {body}
  </ReplyEntry>;
}
