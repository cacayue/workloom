import { createHash, randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { open, mkdir, rename, rm, readdir, stat, writeFile, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { ORPCError } from "@orpc/server";
import { SUPPORTED_IMAGE_MIME_TYPES as formats, MAX_IMAGE_BYTES, MAX_FILE_BYTES, MAX_TOTAL_IMAGE_BYTES, MAX_MESSAGE_ATTACHMENTS, type AttachmentRef } from "@workloom/contracts";

const fileId = /^(pending|[0-9a-f]{64})-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([a-z0-9]{1,10})$/;
const segment = (threadId: string) => createHash("sha256").update(threadId).digest("hex");
const parseId = (id: string) => {
  const match = fileId.exec(id);
  if (!match || match[0] !== id || match[3] === "part") throw new ORPCError("BAD_REQUEST");
  return { owner: match[1], ext: match[3]! };
};

function fileExtension(name: string) {
  const ext = extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) && ext !== ".part" ? ext.slice(1) : "bin";
}
const contentTypes = new Map(Object.entries({
  ...formats, jpg: formats.jpeg, pdf: "application/pdf",
  ...Object.fromEntries(["txt", "md", "json", "csv"].map(ext => [ext, "text/plain; charset=utf-8"])),
}));

export function rasterMime(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return formats.png;
  if (data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return formats.jpeg;
  const header = data.toString("latin1", 0, 12);
  if (/^GIF8[79]a/.test(header)) return formats.gif;
  if (header.startsWith("RIFF") && header.slice(8) === "WEBP") return formats.webp;
}

export class AttachmentStore {
  private readonly held = new Map<string, number>();
  private lastSweep = 0;
  private readonly attachmentIds: (threadId?: string) => ReadonlySet<string>;
  private readonly dir: string;
  private readonly threadIds: () => readonly string[];
  private readonly authorize: (threadId: string) => Promise<void>;
  constructor(dir: string, threadIds: () => readonly string[], authorize: (threadId: string) => Promise<void>,
    attachmentIds: (threadId?: string) => ReadonlySet<string>) {
    this.attachmentIds = attachmentIds;
    this.authorize = authorize;
    this.dir = dir;
    this.threadIds = threadIds;
  }

  async sweep() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const now = Date.now();
    if (now - this.lastSweep < 900_000) return;
    this.lastSweep = now;
    const candidates: string[] = [];
    for (const name of await readdir(this.dir)) {
      const ttl = name.endsWith(".part") ? 3600_000 : name.startsWith("pending-") ? 86400_000 : 0;
      const owner = !ttl && fileId.exec(name)?.[1];
      if (!ttl && !owner) continue;
      if (owner) {
        candidates.push(name);
        continue;
      }
      const path = join(this.dir, name);
      const info = await stat(path).catch(error => { if (error.code !== "ENOENT") throw error; });
      if (info && now - info.mtimeMs > ttl && !this.held.has(name)) await rm(path, { force: true });
    }
    this.reconcile(candidates);
  }

  // No await between checking the committed inputs, checking in-flight leases and unlinking.
  private reconcile(ids: readonly string[], threadId?: string) {
    if (!ids.length) return;
    try {
      const committed = this.attachmentIds(threadId);
      for (const id of ids) {
        if (!this.held.has(id) && !committed.has(id)) rmSync(join(this.dir, id), { force: true });
      }
    } catch {
      // A locked database or filesystem leaves the copy for the next sweep, never changes admission.
      this.lastSweep = 0;
    }
  }

  async upload(source: AsyncIterable<Buffer>, kind: string, name: string, mimeType: string, origin?: "pasted-text"): Promise<AttachmentRef> {
    if (!name.trim() || name.length > 255 || /[\x00-\x1f]/u.test(name)) throw new ORPCError("BAD_REQUEST");
    if (kind !== "file" && kind !== "image") throw new ORPCError("BAD_REQUEST");
    const ext = kind === "file" ? fileExtension(name) : Object.entries(formats).find(([, mime]) => mime === mimeType)?.[0];
    if (!ext) throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
    await this.sweep();
    const uuid = randomUUID();
    const id = `pending-${uuid}.${ext}`;
    const temp = join(this.dir, uuid + ".part");
    const handle = await open(temp, "wx", 0o600);
    const hash = createHash("sha256");
    let sizeBytes = 0;
    let header: Buffer = Buffer.alloc(0);
    try {
      try {
        for await (const chunk of source) {
          sizeBytes += chunk.length;
          if (sizeBytes > (kind === "file" ? MAX_FILE_BYTES : MAX_IMAGE_BYTES)) throw new ORPCError("PAYLOAD_TOO_LARGE");
          if (kind === "image" && header.length < 12) header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)]);
          hash.update(chunk);
          await handle.writeFile(chunk);
        }
        if (kind === "image" && rasterMime(header) !== mimeType) throw new ORPCError("UNSUPPORTED_MEDIA_TYPE");
      } finally { await handle.close(); }
      await rename(temp, join(this.dir, id));
      return { id, kind, ...(origin && { source: origin }), name, mimeType, sizeBytes, sha256: hash.digest("hex") };
    } finally { await rm(temp, { force: true }); }
  }

  // Uploads remain readable before claim. A claimed file requires a still-readable owner, not just its filename.
  async readContent(id: string) {
    const { owner } = parseId(id);
    // A pending URL must not bypass revocation while its claimed copy awaits cleanup.
    const owners = owner === "pending"
      ? (await readdir(this.dir)).filter(name => name !== id && fileId.test(name) && name.endsWith(id.slice("pending".length)))
        .map(name => parseId(name).owner)
      : [owner];
    for (const claimed of owners) {
      const threadId = this.threadIds().find(thread => segment(thread) === claimed);
      if (!threadId) throw new ORPCError("NOT_FOUND");
      try { await this.authorize(threadId); }
      catch { throw new ORPCError("NOT_FOUND"); }
      if (!this.threadIds().includes(threadId)) throw new ORPCError("NOT_FOUND");
    }
    return this.content(id);
  }
  content(id: string) {
    const { ext } = parseId(id);
    return { absPath: join(this.dir, id), mimeType: contentTypes.get(ext) ?? "application/octet-stream" };
  }
  async remove(id: string) {
    if (parseId(id).owner !== "pending") throw new ORPCError("CONFLICT");
    await rm(this.content(id).absPath);
  }
  async claim(threadId: string, refs: readonly AttachmentRef[]) {
    if (refs.length > MAX_MESSAGE_ATTACHMENTS || refs.reduce((sum, ref) => sum + (ref.kind === "image" ? ref.sizeBytes : 0), 0) > MAX_TOTAL_IMAGE_BYTES) throw new ORPCError("BAD_REQUEST");
    const owner = segment(threadId);
    const copies = new Set<string>();
    const held = new Set<string>();
    for (const { id } of refs) {
      const parsed = parseId(id);
      if (parsed.owner !== owner && parsed.owner !== "pending") throw new ORPCError("FORBIDDEN");
      held.add(id);
      const target = id.replace(/^pending-/, owner + "-");
      held.add(target);
      copies.add(target);
    }
    for (const id of held) this.held.set(id, (this.held.get(id) ?? 0) + 1);
    const release = () => {
      for (const id of held) {
        const count = this.held.get(id)!;
        if (count === 1) this.held.delete(id);
        else this.held.set(id, count - 1);
      }
      this.reconcile([...copies], threadId);
    };
    try {
      return { refs: await this.copy(owner, refs), [Symbol.dispose]: release };
    } catch (error) {
      release();
      throw error;
    }
  }
  private async copy(owner: string, refs: readonly AttachmentRef[]) {
    const result: AttachmentRef[] = [];
    for (const ref of refs) {
      const parsed = parseId(ref.id);
      const { absPath, mimeType } = parsed.owner === "pending" ? await this.readContent(ref.id) : this.content(ref.id);
      const data = await readFile(absPath).catch(error => {
        if (error.code === "ENOENT") throw new ORPCError("NOT_FOUND");
        throw error;
      });
      if ((ref.kind === "image" ? (mimeType !== ref.mimeType || rasterMime(data) !== mimeType || data.length > MAX_IMAGE_BYTES) : (fileExtension(ref.name) !== parsed.ext || data.length > MAX_FILE_BYTES)) || ref.sizeBytes !== data.length || ref.sha256 !== createHash("sha256").update(data).digest("hex")) throw new ORPCError("BAD_REQUEST");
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
    const files = await readdir(this.dir).catch(error => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const name of files) {
      if (!name.startsWith(prefix) || !fileId.test(name)) continue;
      // The pending upload and its claimed copy share the upload UUID. Never follow paths supplied by a message.
      await rm(join(this.dir, "pending-" + name.slice(prefix.length)), { force: true });
      await rm(join(this.dir, name), { force: true });
    }
  }
}
