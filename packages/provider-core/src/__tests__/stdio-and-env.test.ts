import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildProcessEnvironment, parseLaunchArgs } from "../env/launch.ts";

import { Effect, Exit, Stream } from "effect";
import { makeJsonlReader } from "../process/stdio-jsonl-transport.ts";

const FC_OPTIONS = { seed: 28301, numRuns: 100 };

const envKeyArb = fc
  .stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,12}$/)
  .filter((key) => !["__proto__", "constructor", "prototype", "toString", "valueOf"].includes(key));

const proxyAndTlsKeyArb = fc.constantFrom(
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "ALL_PROXY",
  "http_proxy",
  "https_proxy",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "CUSTOM_TOKEN",
  "custom_token",
);

const appImagePathKeyArb = fc.constantFrom(
  "PATH",
  "LD_LIBRARY_PATH",
  "XDG_DATA_DIRS",
  "QT_PLUGIN_PATH",
  "APPDIR",
  "APPIMAGE",
);

const envLayerArb = fc.dictionary(
  fc.oneof(envKeyArb, proxyAndTlsKeyArb, appImagePathKeyArb),
  fc.option(fc.string({ maxLength: 40 }), { nil: undefined }),
  { maxKeys: 12 },
);

const randomizeCase = (value: string, bits: number): string =>
  [...value]
    .map((ch, idx) => ((bits >> (idx % 16)) & 1 ? ch.toUpperCase() : ch.toLowerCase()))
    .join("");

const quoteDouble = (argv: readonly string[]): string =>
  argv.map((arg) => `"${arg.replace(/([\\"])/g, "\\$1")}"`).join(" ");

const quoteBackslash = (argv: readonly string[]): string =>
  argv
    .map((arg) => (arg === "" ? '""' : arg.replace(/([\s'"\\])/g, "\\$1")))
    .join(" ");

const latestDefinedByUpperKey = (
  layer: Readonly<Record<string, string | undefined>>,
): Map<string, string> => {
  const result = new Map<string, string>();
  for (const [name, value] of Object.entries(layer)) {
    if (value !== undefined) {
      result.set(name.toUpperCase(), value);
    }
  }
  return result;
};

describe("P1: buildProcessEnvironment properties", () => {
  it("preserves non-blocked keys (incl. proxy/TLS), deduplicates case-insensitively, strips AppImage & stripKeys, and enforces inject > instance > base", () => {
    fc.assert(
      fc.property(
        envLayerArb,
        envLayerArb,
        envLayerArb,
        fc.array(fc.tuple(fc.oneof(envKeyArb, proxyAndTlsKeyArb), fc.nat()), { maxLength: 8 }),
        fc.boolean(),
        (rawBase, instance, inject, stripSpecs, withAppImage) => {
          const mount = "/tmp/.mount_WorkloomTest";
          const base: Record<string, string | undefined> = { ...rawBase };
          if (withAppImage) {
            base.APPDIR = mount;
            base.APPIMAGE = "/opt/Workloom.AppImage";
            base.ARGV0 = "workloom";
            base.OWD = "/home/user";
            base.PATH = `${mount}:${mount}/usr/bin:/usr/local/bin:/usr/bin`;
            base.LD_LIBRARY_PATH = `${mount}/usr/lib:/usr/lib`;
          } else {
            // Ensure random base doesn't accidentally contain APPDIR in lowercase/uppercase when testing non-AppImage mode
            for (const key of Object.keys(base)) {
              if (key.toUpperCase() === "APPDIR") delete base[key];
            }
          }

          const stripKeys = stripSpecs.map(([key, bits]) => randomizeCase(key, bits));
          const blocked = new Set(stripKeys.map((key) => key.toUpperCase()));

          const output = buildProcessEnvironment(base, instance, { stripKeys, inject });
          const outputKeys = Object.keys(output);

          // 1. Zero case-duplicate keys in output
          const upperOutputKeys = outputKeys.map((k) => k.toUpperCase());
          expect(new Set(upperOutputKeys).size).toBe(outputKeys.length);

          // 2. Case-insensitive stripKeys exclusion
          for (const upperKey of upperOutputKeys) {
            expect(blocked.has(upperKey)).toBe(false);
          }

          const baseMap = latestDefinedByUpperKey(base);
          const instanceMap = latestDefinedByUpperKey(instance);
          const injectMap = latestDefinedByUpperKey(inject);
          const outputByUpper = new Map(
            Object.entries(output).map(([k, v]) => [k.toUpperCase(), v] as const),
          );

          // 3. Priority invariants (inject > instance > base) and AppImage sanitization
          const appImageVars = new Set(["APPDIR", "APPIMAGE", "ARGV0", "OWD"]);
          const appImagePathVars = new Set(["PATH", "LD_LIBRARY_PATH", "XDG_DATA_DIRS", "QT_PLUGIN_PATH"]);
          for (const [key, value] of injectMap) {
            if (!blocked.has(key)) expect(outputByUpper.get(key)).toBe(value);
          }
          for (const [key, value] of instanceMap) {
            if (!blocked.has(key) && !injectMap.has(key)) expect(outputByUpper.get(key)).toBe(value);
          }
          for (const [key, value] of baseMap) {
            if (blocked.has(key) || injectMap.has(key) || instanceMap.has(key)) continue;
            if (withAppImage && appImageVars.has(key)) {
              expect(outputByUpper.has(key)).toBe(false);
            } else if (withAppImage && appImagePathVars.has(key)) {
              const outVal = outputByUpper.get(key);
              expect(outVal).toBeDefined();
              const outSegs = outVal === "" ? [] : outVal!.split(":");
              expect(outSegs.some((seg) => seg === mount || seg.startsWith(`${mount}/`))).toBe(false);
              expect(outSegs).toStrictEqual(value.split(":").filter((p) => p !== mount && !p.startsWith(`${mount}/`) && p !== ""));
            } else {
              expect(outputByUpper.get(key)).toBe(value);
            }
          }
        },
      ),
      FC_OPTIONS,
    );
  });

  it("ignores undefined case-alias APPDIR entries when detecting AppImage mount and keeps instance overrides", () => {
    const out = buildProcessEnvironment(
      {
        appdir: undefined,
        APPDIR: "/tmp/.mount_App",
        PATH: "/tmp/.mount_App/usr/bin:/usr/bin",
      },
      {
        APPDIR: "/custom/appdir",
        LD_LIBRARY_PATH: "/tmp/.mount_App/lib:/usr/lib",
      },
    );
    expect(out.APPDIR).toBe("/custom/appdir");
    expect(out.PATH).toBe("/usr/bin");
    expect(out.LD_LIBRARY_PATH).toBe("/tmp/.mount_App/lib:/usr/lib");
  });
});

describe("P2: parseLaunchArgs properties", () => {
  it("handles whitespace-only inputs and non-escape backslashes inside double quotes", () => {
    expect(parseLaunchArgs("   \t\n  ")).toStrictEqual([]);
    expect(parseLaunchArgs('"\\a"')).toStrictEqual(["\\a"]);
  });
  const trickyTokenArb = fc.oneof(
    fc.constant(""),
    fc.constant(" "),
    fc.constant("'"),
    fc.constant('"'),
    fc.constant("\\"),
    fc.constant("foo\\"),
    fc.constant('a "b" \'c\' \\d\\'),
    fc.constant("C:\\Users\\alice\\codex.exe"),
    fc.string({ maxLength: 32 }),
  );

  it("satisfies round-trip parseLaunchArgs(quoteArgv(argv)) === argv under both double-quote and backslash escaping", () => {
    fc.assert(
      fc.property(fc.array(trickyTokenArb, { maxLength: 16 }), (argv) => {
        expect(parseLaunchArgs(quoteDouble(argv))).toStrictEqual(argv);
        expect(parseLaunchArgs(quoteBackslash(argv))).toStrictEqual(argv);
      }),
      FC_OPTIONS,
    );
  });

  it("throws SyntaxError on unclosed quotes or dangling trailing escape", () => {
    const safePrefixArb = fc.stringMatching(/^[a-zA-Z0-9_-]{0,12}$/);

    fc.assert(
      fc.property(
        safePrefixArb,
        fc.constantFrom("'", '"'),
        safePrefixArb,
        (prefix, quote, tail) => {
          expect(() => parseLaunchArgs(`${prefix} ${quote}${tail}`)).toThrow(SyntaxError);
        },
      ),
      FC_OPTIONS,
    );

    fc.assert(
      fc.property(safePrefixArb, fc.integer({ min: 0, max: 3 }), (prefix, pairs) => {
        const oddBackslashes = "\\".repeat(pairs * 2 + 1);
        expect(() => parseLaunchArgs(`${prefix}${oddBackslashes}`)).toThrow(SyntaxError);
      }),
      FC_OPTIONS,
    );
  });

  it("preserves Windows-style non-escape backslash paths verbatim", () => {
    const segmentArb = fc.stringMatching(/^[a-zA-Z0-9._-]{1,10}$/);
    fc.assert(
      fc.property(
        fc.constantFrom("C:", "D:", "E:"),
        fc.array(segmentArb, { minLength: 1, maxLength: 5 }),
        (drive, segments) => {
          const winPath = `${drive}\\${segments.join("\\")}`;
          expect(parseLaunchArgs(winPath)).toStrictEqual([winPath]);
        },
      ),
      FC_OPTIONS,
    );
  });

});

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

  it("preserves CRLF frames and the unterminated UTF-8 tail", async () => {
    const lines: string[] = [];
    const reader = makeJsonlReader<string>(1024, () => "overflow", line => Effect.sync(() => { lines.push(line); }));
    const bytes = new TextEncoder().encode("1\r\n2\n\"尾\"");
    await Effect.runPromise(Stream.fromIterable(Array.from(bytes, byte => Uint8Array.of(byte))).pipe(
      Stream.decodeText(), Stream.runForEach(reader.push), Effect.andThen(reader.finish()),
    ));
    expect(lines).toEqual(["1", "2", '"尾"']);
  });

  it("counts a split surrogate pair once at the byte limit and resets after overflow", async () => {
    const lines: string[] = [];
    const reader = makeJsonlReader(4, () => "overflow", line => Effect.sync(() => { lines.push(line); }));
    await Effect.runPromise(Effect.gen(function* () {
      yield* reader.push("\uD83D");
      yield* reader.push("\uDE80\n");
      expect(lines).toEqual(["🚀"]);
      yield* reader.push("🚀");
      const error = yield* Effect.flip(reader.push("x\n"));
      expect(error).toBe("overflow");
      yield* reader.push("next\n");
    }));
    expect(lines).toEqual(["🚀", "next"]);
  });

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
