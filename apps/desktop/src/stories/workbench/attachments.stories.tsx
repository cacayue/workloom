import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { AttachmentTray, type TrayItem } from "@/features/thread/attachment-tray";
import { MessageAttachments } from "@/features/thread/message-attachments";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { TiptapComposer, type ComposerFocusHandle } from "@/features/thread/tiptap-composer";

const photo = { id: "stack", kind: "image", name: "stack.png", src: "/api/attachments/stack.png/content" } as const;
function screenshot(id: string, width: number, height: number, accent: string) {
  const rows = Array.from({ length: Math.floor((height - 108) / 32) }, (_, i) =>
    `<rect x="28" y="${76 + i * 32}" width="${(width - 56) * (1 - i % 4 / 6)}" height="14" fill="#cbd5e1"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#f8fafc"/>
    <path fill="${accent}" d="M0 0h${width}v56H0z M0 ${height - 28}h${width}v28H0z"/>
    ${rows.join("")}
    <g fill="white" font-family="monospace" text-anchor="middle">
      <text x="50%" y="39" font-size="32">${id}</text>
      <text x="50%" y="${height - 6}" font-size="22">END · ${id}</text>
    </g>
    <path fill="#fbbf24" d="M0 0h20v20H0z M${width} 0h-20v20h20z M0 ${height}h20v-20H0z M${width} ${height}h-20v-20h20z"/>
  </svg>`;
  return { ...photo, id, name: "image.png", src: "data:image/svg+xml," + encodeURIComponent(svg) };
}

const images = [
  screenshot("A", 800, 400, "#0369a1"),
  screenshot("B", 320, 560, "#be123c"),
  screenshot("C", 320, 1440, "#047857"),
  { ...photo, id: "small", name: "small.svg", src: "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><circle cx="18" cy="18" r="14" fill="none" stroke="#14b8a6" stroke-width="6"/></svg>') },
];
const broken = { ...photo, id: "missing", name: "missing.png", src: "/missing.png" };
const text = "desktop → runtime → provider\n".repeat(1200);
const note = { id: "notes", kind: "file", source: "pasted-text", name: "notes.txt", text, sizeBytes: new Blob([text]).size } as const;
const files = [
  { id: "spec", name: "spec.pdf", sizeBytes: 2400000 },
  { id: "archive", name: "archive.zip", sizeBytes: 5600000 },
  { id: "report", name: "report.csv", sizeBytes: 12000 },
].map(file => ({ ...file, kind: "file" as const }));
const mixed = [images[0]!, files[0]!, images[1]!, note, ...images.slice(2), ...files.slice(1)];
const ready: TrayItem[] = mixed.map(item => ({ id: item.id, status: "ready", item }));
const external = "https://www.w3.org/Icons/w3c_home.png";
function Page({ initial = ready, editing = false, dragging = false, narrow = false, body = false, messages = mixed }: {
  initial?: TrayItem[]; editing?: boolean; dragging?: boolean; narrow?: boolean; body?: boolean; messages?: typeof mixed;
}) {
  const { t } = useTranslation("workbench");
  const editor = useRef<ComposerFocusHandle>(null);
  const [items, setItems] = useState(initial);
  const [sent, setSent] = useState<TrayItem[]>([]);
  const [sentText, setSentText] = useState("");
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const owned = urls.current;
    return () => { for (const url of owned) URL.revokeObjectURL(url); };
  }, []);
  useEffect(() => {
    for (const url of urls.current) {
      if ([...items, ...sent].some(entry => entry.status === "ready" && entry.item.kind === "image" && entry.item.src === url)) continue;
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }
  }, [items, sent]);
  function paste(files: readonly File[]) {
    const entries = files.map((file): TrayItem => {
      const id = crypto.randomUUID();
      const name = file.name;
      if (!file.type.startsWith("image/")) {
        return { id, status: "ready", item: { kind: "file", name, sizeBytes: file.size } };
      }
      const src = URL.createObjectURL(file);
      urls.current.add(src);
      return { id, status: "ready", item: { kind: "image", name, src } };
    });
    setItems(current => [...current, ...entries]);
  }
  const [draft, setDraft] = useState("");
  const [address, setAddress] = useState(external);
  return <main className={`mx-auto flex min-h-screen w-full flex-col gap-6 py-4 text-primary ${narrow ? "max-w-[320px]" : "max-w-3xl"}`}>
    {sent.length > 0 ? <MessageAttachments items={sent.flatMap(entry =>
      entry.status === "ready" ? [{ ...entry.item, id: entry.id }] : []
    )} /> : !sentText && messages.length > 0 && <MessageAttachments items={messages} />}
    {sentText && <p className="self-end whitespace-pre-wrap [overflow-wrap:anywhere]">{sentText}</p>}
    {body && <>
      <MessageMarkdown threadId="example" files={[]} text={`![stack.png](${photo.src})

![W3C](${address})

![invalid.png](../invalid.png)

![missing.png](/api/attachments/missing.png/content)`} />
      <Button className="self-start" onClick={() => setAddress(current => current === external ? external + "?v=2" : external)}>W3C ↔ W3C ?v=2</Button>
    </>}
    <div className="mt-auto">
      {editing && <p className="mb-2 text-meta text-secondary">{t("attEditing")}</p>}
      <TiptapComposer editorRef={editor} onPasteFiles={paste} placeholder={t("attPlaceholder")} fileState={{ status: "unbound" }} value={draft} onChange={setDraft}
        attachmentTray={(items.length > 0 || dragging) && <AttachmentTray focusEditor={() => editor.current?.focus()} items={items} dragging={dragging} onRemove={id => setItems(items.filter(i => i.id !== id))} onRetry={id => setItems(items.map(i => i.id === id && i.status === "error" ? { id, status: "uploading", name: i.name, progress: 24 } : i))} />}
        onAddAttachment={() => setItems([...items, { status: "ready", id: crypto.randomUUID(), item: files[0]! }])}
        primaryAction={<Button variant="ink" disabled={items.some(i => i.status === "uploading") || (!draft && !items.some(i => i.status === "ready"))} onClick={() => { setSent(items); setSentText(draft); setItems([]); setDraft(""); }}>{t(editing ? "attSave" : "attSend")}</Button>} />
    </div>
  </main>;
}
export default { title: "Workbench/Attachments", component: Page, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Page>;
type Story = StoryObj<typeof Page>;
export const Ready: Story = {};
const panorama = screenshot("D", 1440, 320, "#4338ca");
export const Narrow: Story = {
  args: {
    narrow: true,
    initial: [{ id: panorama.id, status: "ready", item: panorama }, ...ready],
    messages: [panorama, ...mixed],
  },
};
export const Single: Story = { args: { initial: ready.slice(0, 1), messages: images.slice(0, 1) } };
export const Markdown: Story = { args: { body: true, initial: [], messages: [] } };
export const Empty: Story = { args: { initial: [], messages: [] } };
export const Uploading: Story = { args: { initial: [{ id: "upload", name: "overview.png", status: "uploading", progress: 62 }] } };
export const Errors: Story = { args: { messages: [broken], initial: [{ id: broken.id, status: "ready", item: broken }, ...(["attSize", "attFailed"] as const).map((reason, i) => ({ id: reason, status: "error" as const, reason, name: ["large.zip", "chart.png"][i]! }))] } };
export const Dragging: Story = { args: { dragging: true, initial: [] } };
export const EditingQueue: Story = { args: { editing: true } };
