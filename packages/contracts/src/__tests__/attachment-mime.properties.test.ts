import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  attachmentRefSchema,
} from "../runtime/thread-input.ts";

const FC_OPTIONS = { seed: 28305, numRuns: 100 };

const supportedMimes = new Set<string>(Object.values(SUPPORTED_IMAGE_MIME_TYPES));

const classifyAttachmentKind = (mimeType: string): "image" | "file" =>
  supportedMimes.has(mimeType) ? "image" : "file";

describe("P5 (contracts): SUPPORTED_IMAGE_MIME_TYPES & attachmentRefSchema properties", () => {
  it("classifies exactly PNG/JPEG/WebP/GIF as image and routes unsupported visual formats to file", () => {
    expect(supportedMimes).toStrictEqual(
      new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]),
    );

    const unsupportedVisualMimes = fc.constantFrom(
      "image/svg+xml",
      "image/heic",
      "image/heif",
      "image/avif",
      "image/bmp",
      "image/tiff",
      "image/x-icon",
      "image/jxl",
      "application/pdf",
      "text/plain",
      "application/octet-stream",
    );

    fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom(...Object.values(SUPPORTED_IMAGE_MIME_TYPES)),
          unsupportedVisualMimes,
          fc.string({ minLength: 1, maxLength: 32 }).filter((s) => !supportedMimes.has(s)),
        ),
        fc.integer({ min: 1, max: MAX_FILE_BYTES }),
        (mimeType, sizeBytes) => {
          const kind = classifyAttachmentKind(mimeType);
          expect(kind).toBe(supportedMimes.has(mimeType) ? "image" : "file");

          const ref = {
            id: "pending-00000000-0000-4000-8000-000000000001.bin",
            kind,
            name: "sample.bin",
            mimeType,
            sizeBytes,
            sha256: "a".repeat(64),
          };
          const limit = kind === "image" ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
          expect(attachmentRefSchema.safeParse(ref).success).toBe(sizeBytes <= limit);
        },
      ),
      FC_OPTIONS,
    );
  });
});
