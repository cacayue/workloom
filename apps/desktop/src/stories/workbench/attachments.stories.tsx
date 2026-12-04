import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { AttachmentTray, type TrayItem } from "@/features/thread/attachment-tray";
import { MessageAttachments } from "@/features/thread/message-attachments";
import { SafeMarkdownImage } from "@/features/thread/safe-markdown-image";
import { TiptapComposer } from "@/features/thread/tiptap-composer";

const photo = { id: "stack", kind: "image", name: "stack.png", src: "/api/attachments/stack.png/content" } as const;
const text = "desktop → runtime → provider\n".repeat(1200);
const note = { id: "notes", kind: "file", source: "pasted-text", name: "notes.txt", text, sizeBytes: new Blob([text]).size } as const;
const files = [
  { id: "spec", name: "spec.pdf", sizeBytes: 2400000 },
  { id: "archive", name: "archive.zip", sizeBytes: 5600000 },
  { id: "report", name: "report.csv", sizeBytes: 12000 },
].map(file => ({ ...file, kind: "file" as const }));
const ready: TrayItem[] = [photo, ...files, note].map(item => ({ id: item.id, status: "ready", item }));
function Page({ initial = ready, editing = false, dragging = false }: { initial?: TrayItem[]; editing?: boolean; dragging?: boolean }) {
  const { t } = useTranslation("workbench");
  const [items, setItems] = useState(initial);
  const [draft, setDraft] = useState("");
  return <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 bg-surface p-4 text-primary">
    <div className="ml-auto max-w-full rounded-lg bg-hover p-3"><MessageAttachments items={[photo, ...files, note, { ...photo, id: "missing", name: "missing.png", src: "/missing.png" }]} /></div>
    <section className="flex flex-wrap items-center gap-3">
      <SafeMarkdownImage src={photo.src} alt={photo.name} threadId="example" />
      <SafeMarkdownImage src="https://www.w3.org/Icons/w3c_home.png" alt="W3C" threadId="example" />
      <SafeMarkdownImage src="missing.png" alt="missing.png" threadId="example" />
    </section>
    <div className="mt-auto">
      {editing && <p className="mb-2 text-meta text-secondary">{t("attEditing")}</p>}
      <TiptapComposer placeholder={t("attPlaceholder")} fileState={{ status: "unbound" }} value={draft} onChange={setDraft}
        attachmentTray={(items.length > 0 || dragging) && <AttachmentTray items={items} dragging={dragging} onRemove={id => setItems(items.filter(i => i.id !== id))} onRetry={id => setItems(items.map(i => i.id === id && i.status === "error" ? { id, status: "uploading", name: i.name, progress: 24 } : i))} />}
        onAddAttachment={() => setItems([...items, { status: "ready", id: crypto.randomUUID(), item: files[0]! }])}
        primaryAction={<Button variant="ink" disabled={items.some(i => i.status === "uploading") || (!draft && !items.some(i => i.status === "ready"))} onClick={() => { setItems([]); setDraft(""); }}>{t(editing ? "attSave" : "attSend")}</Button>} />
    </div>
  </main>;
}
export default { title: "Workbench/Attachments", component: Page, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Page>;
type Story = StoryObj<typeof Page>;
export const Ready: Story = {};
export const Empty: Story = { args: { initial: [] } };
export const Uploading: Story = { args: { initial: [{ id: "upload", name: "overview.png", status: "uploading", progress: 62 }] } };
export const Errors: Story = { args: { initial: [...ready, ...(["attSize", "attFailed"] as const).map((reason, i) => ({ id: reason, status: "error" as const, reason, name: ["large.zip", "chart.png"][i]! }))] } };
export const Dragging: Story = { args: { dragging: true, initial: [] } };
export const EditingQueue: Story = { args: { editing: true } };
