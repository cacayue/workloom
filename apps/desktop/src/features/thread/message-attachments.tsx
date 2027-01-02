import { AttachmentPreview, type PreviewAttachment } from "./attachment-preview";

export function MessageAttachments({ items }: { items: readonly (PreviewAttachment & { id: string })[] }) {
  return <div className="flex max-w-full flex-wrap items-start justify-end gap-2">
    {items.map(item => <AttachmentPreview key={item.id} item={item} scene="message" />)}
  </div>;
}
