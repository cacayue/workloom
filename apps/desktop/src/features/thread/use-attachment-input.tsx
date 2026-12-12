import { useEffect, useRef, useState } from "react";
import type { AttachmentRef } from "@workloom/contracts";
import { previewAttachment, releaseAttachment, uploadAttachment } from "./attachment-client";
import { AttachmentTray, type TrayItem } from "./attachment-tray";

export function useAttachmentInput(refs: AttachmentRef[], change: (fn: (refs: AttachmentRef[]) => AttachmentRef[]) => void, locked: boolean) {
  const picker = useRef<HTMLInputElement>(null);
  const transfers = useRef(new Map<string, { file: File; pasted: boolean; controller: AbortController }>());
  const [items, setItems] = useState<TrayItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const active = transfers.current;
    return () => { for (const transfer of active.values()) transfer.controller.abort(); active.clear(); };
  }, []);
  function start(file: File, pasted = false, id = crypto.randomUUID() as string) {
    if (locked) return;
    const controller = new AbortController();
    transfers.current.set(id, { file, pasted, controller });
    const put = (item: TrayItem) => setItems(list => [...list.filter(i => i.id !== id), item]);
    const progress = (progress: number) => put({ id, status: "uploading", name: file.name, progress });
    progress(0);
    void uploadAttachment(file, pasted, controller.signal, progress).then(ref => {
      if (controller.signal.aborted) return releaseAttachment(ref.id);
      change(list => [...list, ref]);
      transfers.current.delete(id);
      setItems(list => list.filter(i => i.id !== id));
    }).catch(status => {
      if (!controller.signal.aborted) put({ id, name: file.name, status: "error", reason: status === 413 ? "attSize" : status === 415 || status === 400 ? "attFormat" : "attFailed" });
    });
  }
  const files = (list: readonly File[]) => { for (const file of list) start(file); };
  return {
    clear() {
      for (const transfer of transfers.current.values()) transfer.controller.abort();
      transfers.current.clear();
      setItems([]);
      setError("");
      change(() => []);
      for (const ref of refs) void releaseAttachment(ref.id).catch(e => setError(String(e)));
    },
    busy: items.some(i => i.status === "uploading"),
    picker: <input hidden type="file" multiple ref={picker} onChange={e => { files(Array.from(e.target.files ?? [])); e.target.value = ""; }} />,
    drag: {
      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(!locked); } },
      onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); },
      onDrop: (e: React.DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); setDragging(false); files(Array.from(e.dataTransfer.files)); } },
    },
    props: {
      onAddAttachment: () => picker.current?.click(), onPasteFiles: files,
      onLongTextPaste: (text: string) => {
        const file = new File([text], "pasted-text.txt", { type: "text/plain" });
        if (file.size < 32 * 1024 || locked) return false;
        start(file, true); return true;
      },
      attachmentTray: (refs.length || items.length || dragging || error) ? <><AttachmentTray dragging={dragging} items={[...refs.map(ref => ({ id: ref.id, status: "ready" as const, item: previewAttachment(ref) })), ...items]} onRemove={id => {
        if (locked) return;
        const transfer = transfers.current.get(id);
        if (transfer) { transfer.controller.abort(); transfers.current.delete(id); setItems(list => list.filter(i => i.id !== id)); }
        else { change(list => list.filter(i => i.id !== id)); void releaseAttachment(id).catch(e => setError(String(e))); }
      }} onRetry={id => { const transfer = transfers.current.get(id); if (transfer) start(transfer.file, transfer.pasted, id); }} />{error && <output>{error}</output>}</> : null,
    },
  };
}
