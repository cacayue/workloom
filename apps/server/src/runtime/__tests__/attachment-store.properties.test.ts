import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ORPCError } from "@orpc/server";
import { SUPPORTED_IMAGE_MIME_TYPES } from "@workloom/contracts";
import { AttachmentStore, rasterMime } from "../attachment-store.ts";

const VALID_HEADERS: Record<(typeof SUPPORTED_IMAGE_MIME_TYPES)[keyof typeof SUPPORTED_IMAGE_MIME_TYPES], Buffer> = {
  "image/png": Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"),
  "image/jpeg": Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  "image/gif": Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00", "latin1"),
  "image/webp": Buffer.concat([Buffer.from("RIFF", "latin1"), Buffer.from([0x24, 0, 0, 0]), Buffer.from("WEBP", "latin1")]),
};

const supportedList = Object.values(SUPPORTED_IMAGE_MIME_TYPES);
const supportedSet = new Set<string>(supportedList);

const classifyKind = (mimeType: string): "image" | "file" =>
  supportedSet.has(mimeType) ? "image" : "file";

async function* singleChunk(buf: Buffer): AsyncIterable<Buffer> {
  yield buf;
}

describe("P5 (server): SUPPORTED_IMAGE_MIME_TYPES & AttachmentStore consistency", () => {
  it("accepts matching (supportedMime, magicBytes), routes unsupported visual mimes to file without 415, and rejects forged magicBytes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "workloom-p5-"));
    try {
      const store = new AttachmentStore(dir, () => ["thread-1"]);

      // 1. Supported MIME + matching magic bytes -> accepted as image & claimable
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...supportedList),
          fc.uint8Array({ minLength: 0, maxLength: 64 }),
          async (mime, trailing) => {
            const payload = Buffer.concat([VALID_HEADERS[mime], Buffer.from(trailing)]);
            expect(rasterMime(payload)).toBe(mime);
            const ref = await store.upload(
              singleChunk(payload),
              classifyKind(mime),
              "sample.img",
              mime,
            );
            expect(ref.kind).toBe("image");
            expect(ref.mimeType).toBe(mime);
            const claimed = await store.claim("thread-1", [ref]);
            expect(claimed).toHaveLength(1);
            expect(claimed[0]!.mimeType).toBe(mime);
          },
        ),
        { seed: 28305, numRuns: 30 },
      );

      // 2. Unsupported visual formats -> classified as "file", never trigger 415
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(
            "image/svg+xml",
            "image/heic",
            "image/avif",
            "image/bmp",
            "image/tiff",
            "image/x-icon",
            "application/pdf",
          ),
          fc.uint8Array({ minLength: 1, maxLength: 64 }),
          async (mime, bytes) => {
            const kind = classifyKind(mime);
            expect(kind).toBe("file");
            const payload = Buffer.from(bytes);
            const ref = await store.upload(singleChunk(payload), kind, "doc.svg", mime);
            expect(ref.kind).toBe("file");
            const claimed = await store.claim("thread-1", [ref]);
            expect(claimed).toHaveLength(1);
          },
        ),
        { seed: 28305, numRuns: 25 },
      );

      // 3. Forged magic bytes for supported image MIME -> MUST fail with UNSUPPORTED_MEDIA_TYPE (415)
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...supportedList),
          fc.uint8Array({ minLength: 0, maxLength: 64 }),
          async (declaredMime, randomBytes) => {
            const payload = Buffer.from(randomBytes);
            fc.pre(rasterMime(payload) !== declaredMime);
            let caught: unknown;
            try {
              await store.upload(singleChunk(payload), "image", "forged.png", declaredMime);
            } catch (err) {
              caught = err;
            }
            expect(caught).toBeInstanceOf(ORPCError);
            expect((caught as ORPCError<string, unknown>).code).toBe("UNSUPPORTED_MEDIA_TYPE");
          },
        ),
        { seed: 28305, numRuns: 30 },
      );

      // 4. Cross-format mismatch (e.g. JPEG bytes declared as image/png) -> 415
      for (const declared of supportedList) {
        for (const actual of supportedList) {
          if (declared === actual) continue;
          await expect(
            store.upload(singleChunk(VALID_HEADERS[actual]), "image", "mismatch.bin", declared),
          ).rejects.toMatchObject({ code: "UNSUPPORTED_MEDIA_TYPE" });
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
