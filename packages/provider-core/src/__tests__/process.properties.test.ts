import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Effect, Exit, Fiber, Stream } from "effect";
import { TestClock } from "effect/testing";
import { makeJsonlReader } from "../process/stdio-jsonl-transport.ts";
import { makeRpcRequestTable } from "../process/rpc-request-table.ts";
import { canonicalizeSelectionOptions } from "../session/selection-options.ts";

const FC_OPTIONS = { seed: 28306, numRuns: 100 };

const splitStringAt = (input: string, rawCutPoints: readonly number[]): readonly string[] => {
  if (input.length === 0) return [""];
  const cuts = [...new Set(rawCutPoints.map((n) => Math.abs(n) % (input.length + 1)))].sort(
    (a, b) => a - b,
  );
  const chunks: string[] = [];
  let prev = 0;
  for (const cut of cuts) {
    chunks.push(input.slice(prev, cut));
    prev = cut;
  }
  chunks.push(input.slice(prev));
  return chunks;
};

const splitBytesAt = (input: Uint8Array, rawCutPoints: readonly number[]): readonly Uint8Array[] => {
  if (input.length === 0) return [input];
  const cuts = [...new Set(rawCutPoints.map((n) => Math.abs(n) % (input.length + 1)))].sort(
    (a, b) => a - b,
  );
  const chunks: Uint8Array[] = [];
  let prev = 0;
  for (const cut of cuts) {
    chunks.push(input.subarray(prev, cut));
    prev = cut;
  }
  chunks.push(input.subarray(prev));
  return chunks;
};

const runJsonlChunks = async (chunks: readonly string[], maxBytes = 64 * 1024) => {
  const lines: string[] = [];
  const reader = makeJsonlReader<string>(
    maxBytes,
    () => "overflow",
    (line) =>
      Effect.sync(() => {
        lines.push(line);
      }),
  );
  await Effect.runPromise(
    Effect.gen(function* () {
      for (const chunk of chunks) {
        yield* reader.push(chunk);
      }
      yield* reader.finish();
    }),
  );
  return lines;
};

describe("P6: makeJsonlReader chunking & overflow properties", () => {
  const frameTextArb = fc
    .array(
      fc.oneof(
        fc.constant("hello"),
        fc.constant("中文帧😀🚀"),
        fc.constant('{"k":"v😀","n":1}'),
        fc.constant("mid\rreturn"),
        fc.string({ maxLength: 40 }),
      ),
      { maxLength: 10 },
    )
    .map((parts) => parts.join("").replace(/\n/g, " "));

  it("produces identical frames regardless of arbitrary chunk cut points (incl. CRLF and surrogate pairs)", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(frameTextArb, { minLength: 1, maxLength: 8 }),
        fc.array(fc.constantFrom("\n", "\r\n"), { minLength: 1, maxLength: 8 }),
        fc.boolean(),
        fc.array(fc.nat({ max: 500 }), { maxLength: 24 }),
        async (frames, separators, trailingNewline, rawCuts) => {
          let payload = "";
          for (let i = 0; i < frames.length; i++) {
            payload += frames[i]!;
            if (i < frames.length - 1 || trailingNewline) {
              payload += separators[i % separators.length]!;
            }
          }

          const wholeLines = await runJsonlChunks([payload]);
          const splitChunks = splitStringAt(payload, rawCuts);
          const chunkedLines = await runJsonlChunks(splitChunks);
          expect(chunkedLines).toStrictEqual(wholeLines);

          // Also verify CRLF split right between '\r' and '\n' when present
          const crlfIndex = payload.indexOf("\r\n");
          const crlfLines =
            crlfIndex !== -1
              ? await runJsonlChunks([payload.slice(0, crlfIndex + 1), payload.slice(crlfIndex + 1)])
              : wholeLines;
          expect(crlfLines).toStrictEqual(wholeLines);

          // Also verify UTF-8 byte splitting through Stream.decodeText()
          const bytes = new TextEncoder().encode(payload);
          const byteChunks = splitBytesAt(bytes, rawCuts);
          const decodedLines: string[] = [];
          const reader = makeJsonlReader<string>(
            64 * 1024,
            () => "overflow",
            (line) =>
              Effect.sync(() => {
                decodedLines.push(line);
              }),
          );
          await Effect.runPromise(
            Stream.fromIterable(byteChunks).pipe(
              Stream.decodeText(),
              Stream.runForEach(reader.push),
              Effect.andThen(reader.finish()),
            ),
          );
          expect(decodedLines).toStrictEqual(wholeLines);
        },
      ),
      { seed: 28306, numRuns: 80 },
    );
  });

  it("rejects any line exceeding maxBytes and clears the internal buffer afterward", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 4, max: 32 }),
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.nat({ max: 100 }), { maxLength: 8 }),
        fc.stringMatching(/^[a-zA-Z0-9]{1,8}$/),
        async (maxBytes, extraBytes, cuts, recoveryLine) => {
          const oversized = "x".repeat(maxBytes + extraBytes);
          const delivered: string[] = [];
          const reader = makeJsonlReader<string>(
            maxBytes,
            () => "OVERFLOW",
            (line) =>
              Effect.sync(() => {
                delivered.push(line);
              }),
          );

          const chunks = splitStringAt(`${oversized}\n`, cuts);
          const pushExit = await Effect.runPromise(
            Effect.exit(
              Effect.forEach(chunks, (chunk) => reader.push(chunk), { discard: true }),
            ),
          );
          expect(Exit.isFailure(pushExit)).toBe(true);
          expect(delivered).toStrictEqual([]);

          // Buffer MUST be cleared after overflow: a subsequent bounded line parses cleanly.
          const bounded = recoveryLine.slice(0, maxBytes);
          await Effect.runPromise(reader.push(`${bounded}\n`).pipe(Effect.andThen(reader.finish())));
          expect(delivered).toStrictEqual([bounded, ""]);
        },
      ),
      { seed: 28306, numRuns: 50 },
    );
  });
});

describe("P8 (core): canonicalizeSelectionOptions & RpcRequestTable properties", () => {
  const optionEntryArb = fc.record({
    id: fc.stringMatching(/^[a-zA-Z0-9_]{1,10}$/),
    value: fc.oneof(fc.string({ maxLength: 16 }), fc.boolean()),
  });

  it("canonicalizeSelectionOptions is invariant under array permutation and object key order", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(optionEntryArb, { selector: (o) => o.id, maxLength: 8 }),
        fc.infiniteStream(fc.nat()),
        (options, randStream) => {
          const permuted = [...options];
          const iter = randStream[Symbol.iterator]();
          for (let i = permuted.length - 1; i > 0; i--) {
            const j = iter.next().value % (i + 1);
            const tmp = permuted[i]!;
            permuted[i] = permuted[j]!;
            permuted[j] = tmp;
          }
          const swappedKeyOrder = permuted.map(({ id, value }) => ({ value, id }));

          expect(JSON.stringify(canonicalizeSelectionOptions(options))).toBe(
            JSON.stringify(canonicalizeSelectionOptions(swappedKeyOrder)),
          );
          expect(canonicalizeSelectionOptions(undefined)).toStrictEqual(
            canonicalizeSelectionOptions([]),
          );
        },
      ),
      FC_OPTIONS,
    );
  });

  it("RpcRequestTable deterministically times out any unresponsive RPC method and clears pending entries", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[a-z0-9/._-]{1,24}$/),
        fc.integer({ min: 50, max: 5000 }),
        async (method, timeoutMs) => {
          const result = await Effect.runPromise(
            Effect.provide(
              Effect.gen(function* () {
                const table = yield* makeRpcRequestTable<string, string>();
                let sentId: number | undefined;
                const fiber = yield* Effect.flip(
                  table.request(
                    method,
                    (id) =>
                      Effect.sync(() => {
                        sentId = id;
                      }),
                    `${timeoutMs} millis`,
                    (id) => `timeout:${method}:${id}`,
                  ),
                ).pipe(Effect.forkChild);

                yield* Effect.yieldNow;
                yield* TestClock.adjust(`${timeoutMs} millis`);
                const error = yield* Fiber.join(fiber);
                const leftover = sentId === undefined ? undefined : yield* table.take(String(sentId));
                return { error, sentId, leftover };
              }),
              TestClock.layer(),
            ),
          );

          expect(result.sentId).toBe(1);
          expect(result.error).toBe(`timeout:${method}:1`);
          expect(result.leftover).toBeUndefined();
        },
      ),
      { seed: 28308, numRuns: 40 },
    );
  });
});
