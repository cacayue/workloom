import { SUPPORTED_IMAGE_MIME_TYPES, attachmentRefSchema, type AttachmentRef } from "@workloom/contracts";
import type { PreviewAttachment } from "./attachment-preview";

const endpoint = "/api/attachments";
const headers = { "X-Workloom-Local": "1" };
export function uploadAttachment(file: File, pasted: boolean, signal: AbortSignal, progress: (percent: number) => void) {
  return new Promise<AttachmentRef>((resolve, reject) => {
    signal.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint);
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.setRequestHeader("X-Attachment-Kind", Object.values(SUPPORTED_IMAGE_MIME_TYPES).some(mime => mime === file.type) ? "image" : "file");
    xhr.setRequestHeader("X-Attachment-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    if (pasted) xhr.setRequestHeader("X-Attachment-Source", "pasted-text");
    xhr.responseType = "json";
    xhr.upload.onprogress = e => { if (e.lengthComputable) progress(100 * e.loaded / e.total); };
    xhr.onload = () => {
      const result = attachmentRefSchema.safeParse(xhr.response);
      if (xhr.status === 201 && result.success) resolve(result.data);
      else reject(xhr.status);
    };
    xhr.onerror = () => reject(0);
    xhr.onabort = () => reject(signal.reason);
    const abort = () => xhr.abort();
    signal.addEventListener("abort", abort);
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    xhr.send(file);
  });
}

export async function releaseAttachment(id: string) {
  if (!id.startsWith("pending-")) return;
  const response = await fetch(endpoint + "/" + encodeURIComponent(id), { method: "DELETE", headers });
  if (!response.ok && response.status !== 404) throw new Error("HTTP " + response.status);
}

export function previewAttachment(ref: AttachmentRef): PreviewAttachment & { id: string } {
  const src = endpoint + "/" + encodeURIComponent(ref.id) + "/content";
  const { id, name, sizeBytes } = ref;
  if (ref.kind === "image") return { id, name, kind: "image", src };
  if (ref.source === "pasted-text") return { id, name, sizeBytes, kind: "file", source: "pasted-text", src };
  return { id, name, sizeBytes, kind: "file" };
}
