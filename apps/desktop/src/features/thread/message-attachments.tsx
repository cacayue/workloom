import { AttachmentPreview, type PreviewAttachment } from "./attachment-preview";

export function MessageAttachments({ items }: { items: readonly (PreviewAttachment & { id: string })[] }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] gap-2">
    {items.map(item => <AttachmentPreview key={item.id} item={item} />)}
  </div>;
}
