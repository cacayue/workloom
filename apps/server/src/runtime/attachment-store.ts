import { createHash, randomUUID } from "node:crypto";
import { open, mkdir, rename, rm, readdir, stat, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ORPCError } from "@orpc/server";
import { MAX_IMAGE_BYTES, MAX_PASTED_TEXT_BYTES, MAX_MESSAGE_ATTACHMENT_BYTES, MAX_MESSAGE_ATTACHMENTS, type AttachmentRef } from "@workloom/contracts";

const formats = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", txt: "text/plain" } as const;
const fileId = /^(pending|[0-9a-f]{64})-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(png|jpeg|webp|gif|txt)$/;
const segment = (threadId: string) => createHash("sha256").update(threadId).digest("hex");
const parseId = (id: string) => {
  const match = fileId.exec(id);
  if (!match || match[0] !== id) throw new ORPCError("BAD_REQUEST");
  return { owner: match[1], ext: match[3] as keyof typeof formats };
};

export function rasterMime(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return formats.png;
  if (data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return formats.jpeg;
  const header = data.toString("latin1", 0, 12);
  if (/^GIF8[79]a/.test(header)) return formats.gif;
  if (header.startsWith("RIFF") && header.slice(8) === "WEBP") return formats.webp;
}

export class AttachmentStore {
  private lastSweep = 0;
  private readonly dir: string;
  private readonly threadIds: () => readonly string[];
  constructor(dir: string, threadIds: () => readonly string[]) {
    this.dir = dir;
    this.threadIds = threadIds;
  }

  async sweep() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const now = Date.now();
    if (now - this.lastSweep < 900_000) return;
    this.lastSweep = now;
    let owners: Set<string> | undefined;
    for (const name of await readdir(this.dir)) {
      const ttl = name.endsWith(".part") ? 3600_000 : name.startsWith("pending-") ? 86400_000 : 0;
      const owner = !ttl && fileId.exec(name)?.[1];
      if (!ttl && !owner) continue;
      if (owner) {
        owners ??= new Set(this.threadIds().map(segment));
        if (owners.has(owner)) continue;
      }
      const path = join(this.dir, name);
      const info = await stat(path).catch(error => { if (error.code !== "ENOENT") throw error; });
      if (info && now - info.mtimeMs > (ttl || 3600_000)) await rm(path, { force: true });
    }
  }

  async upload(source: AsyncIterable<Buffer>, kind: string, name: string, mimeType: string): Promise<AttachmentRef> {
    if (!name.trim() || name.length > 255 || /[\x00-\x1f]/u.test(name)) throw new ORPCError("BAD_REQUEST");
    const ext = Object.entries(formats).find(([, mime]) => mime === mimeType)?.[0];
    if (!ext || (kind !== "image" && kind !== "pasted-text") || (kind === "pasted-text") !== (ext === "txt")) throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
    await this.sweep();
    const uuid = randomUUID();
    const id = `pending-${uuid}.${ext}`;
    const temp = join(this.dir, uuid + ".part");
    const handle = await open(temp, "wx", 0o600);
    const decoder = kind === "pasted-text" ? new TextDecoder("utf-8", { fatal: true }) : null;
    const hash = createHash("sha256");
    let sizeBytes = 0;
    let header: Buffer = Buffer.alloc(0);
    try {
      try {
        for await (const chunk of source) {
          sizeBytes += chunk.length;
          if (sizeBytes > (decoder ? MAX_PASTED_TEXT_BYTES : MAX_IMAGE_BYTES)) throw new ORPCError("PAYLOAD_TOO_LARGE");
          try { decoder?.decode(chunk, { stream: true }); } catch { throw new ORPCError("UNSUPPORTED_MEDIA_TYPE"); }
          if (!decoder && header.length < 12) header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)]);
          hash.update(chunk);
          await handle.writeFile(chunk);
        }
        try { decoder?.decode(); } catch { throw new ORPCError("UNSUPPORTED_MEDIA_TYPE"); }
        if (!decoder && rasterMime(header) !== mimeType) throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
      } finally { await handle.close(); }
      await rename(temp, join(this.dir, id));
      return { id, kind, name, mimeType, sizeBytes, sha256: hash.digest("hex") };
    } finally { await rm(temp, { force: true }); }
  }

  content(id: string) {
    const { ext } = parseId(id);
    return { absPath: join(this.dir, id), mimeType: formats[ext] };
  }
  async remove(id: string) {
    if (parseId(id).owner !== "pending") throw new ORPCError("CONFLICT");
    await rm(this.content(id).absPath);
  }
  async claim(threadId: string, refs: readonly AttachmentRef[]) {
    if (refs.length > MAX_MESSAGE_ATTACHMENTS || refs.reduce((sum, ref) => sum + ref.sizeBytes, 0) > MAX_MESSAGE_ATTACHMENT_BYTES) throw new ORPCError("BAD_REQUEST");
    const owner = segment(threadId);
    const result: AttachmentRef[] = [];
    for (const ref of refs) {
      const parsed = parseId(ref.id);
      if (parsed.owner !== owner && parsed.owner !== "pending") throw new ORPCError("FORBIDDEN");
      const { absPath, mimeType } = this.content(ref.id);
      const data = await readFile(absPath).catch(error => {
        if (error.code === "ENOENT") throw new ORPCError("NOT_FOUND");
        throw error;
      });
      if (mimeType !== ref.mimeType || (ref.kind === "pasted-text") !== (parsed.ext === "txt") || ref.sizeBytes !== data.length || ref.sha256 !== createHash("sha256").update(data).digest("hex")) throw new ORPCError("BAD_REQUEST");
      const id = ref.id.replace(/^pending-/, owner + "-");
      if (id !== ref.id) {
        const part = join(this.dir, randomUUID() + ".part");
        try {
          await writeFile(part, data, { flag: "wx", mode: 0o600 });
          await rename(part, join(this.dir, id));
        } finally { await rm(part, { force: true }); }
      }
      result.push({ ...ref, id });
    }
    return result;
  }
  async removeThread(threadId: string) {
    const prefix = segment(threadId) + "-";
    for (const name of await readdir(this.dir)) if (name.startsWith(prefix)) await rm(join(this.dir, name), { force: true });
  }
}
