import { useLayoutEffect, useRef, useState } from "react";
import type { AttachmentRef } from "@workloom/contracts";
import { previewAttachment, releaseAttachment, uploadAttachment } from "./attachment-client";
import { AttachmentTray, type TrayItem } from "./attachment-tray";

export function useAttachmentInput(refs: AttachmentRef[], change: (fn: (refs: AttachmentRef[]) => AttachmentRef[]) => void, locked: boolean, frozen?: readonly AttachmentRef[]) {
  function releaseRemoved(id: string) {
    if (!frozen?.some(file => file.id === id)) void releaseAttachment(id).catch(e => setError(String(e)));
  }
  const picker = useRef<HTMLInputElement>(null);
  // Launch can become a real thread while a file for the next draft is uploading.
  const applyChange = useRef(change);
  useLayoutEffect(() => { applyChange.current = change; }, [change]);
  const transfers = useRef(new Map<string, { slot: number; file: File; pasted: boolean; controller: AbortController }>());
  // Keep the original slot across retries. Persist only completed refs, in slot order.
  const sequence = useRef(0);
  const completed = useRef(new WeakMap<AttachmentRef, number>());
  const [items, setItems] = useState<TrayItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const active = transfers.current;
    return () => { for (const transfer of active.values()) transfer.controller.abort(); active.clear(); };
  }, []);
  function start(file: File, pasted = false, id = crypto.randomUUID() as string) {
    if (locked) return;
    const controller = new AbortController();
    const slot = transfers.current.get(id)?.slot ?? sequence.current++;
    transfers.current.get(id)?.controller.abort();
    transfers.current.set(id, { slot, file, pasted, controller });
    const put = (item: TrayItem) => {
      if (controller.signal.aborted) return;
      setItems(list => list.some(i => i.id === id) ? list.map(i => i.id === id ? item : i) : [...list, item]);
    };
    const progress = (progress: number) => put({ id, status: "uploading", name: file.name, progress });
    progress(0);
    void uploadAttachment(file, pasted, controller.signal, progress).then(ref => {
      if (controller.signal.aborted) return releaseAttachment(ref.id);
      const positions = completed.current;
      positions.set(ref, slot);
      applyChange.current(list => {
        const next = list.findIndex(entry => (positions.get(entry) ?? -1) > slot);
        return next < 0 ? [...list, ref] : [...list.slice(0, next), ref, ...list.slice(next)];
      });
      transfers.current.delete(id);
      put({ id: ref.id, status: "ready", item: previewAttachment(ref) });
    }).catch(status => {
      if (!controller.signal.aborted) put({ id, name: file.name, status: "error", reason: status === 413 ? "attSize" : status === 415 || status === 400 ? "attFormat" : "attFailed" });
    });
  }
  const slots = items.filter(item => item.status !== "ready" || refs.some(ref => ref.id === item.id));
  const restored = refs.filter(ref => !slots.some(item => item.id === ref.id));
  const files = (list: readonly File[]) => { for (const file of list) start(file); };
  return {
    clear() {
      for (const transfer of transfers.current.values()) transfer.controller.abort();
      transfers.current.clear();
      setItems([]);
      setError("");
      change(() => []);
      for (const ref of refs) releaseRemoved(ref.id);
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
      attachmentTray: (refs.length || slots.length || dragging || error) ? <><AttachmentTray dragging={dragging} items={[...restored.map(ref => ({ id: ref.id, status: "ready" as const, item: previewAttachment(ref) })), ...slots]} onRemove={id => {
        if (locked) return;
        const transfer = transfers.current.get(id);
        if (transfer) { transfer.controller.abort(); transfers.current.delete(id); setItems(list => list.filter(i => i.id !== id)); }
        else { setItems(list => list.filter(i => i.id !== id)); change(list => list.filter(i => i.id !== id)); releaseRemoved(id); }
      }} onRetry={id => { const transfer = transfers.current.get(id); if (transfer) start(transfer.file, transfer.pasted, id); }} />{error && <output>{error}</output>}</> : null,
    },
  };
}
