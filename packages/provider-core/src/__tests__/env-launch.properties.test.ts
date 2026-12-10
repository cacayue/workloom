import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildProcessEnvironment, parseLaunchArgs } from "../env/launch.ts";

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

          // 3. AppImage stripping + priority inject > instance > base
          const expectedByUpper = new Map<string, string>();
          const allUpperKeys = new Set([...baseMap.keys(), ...instanceMap.keys(), ...injectMap.keys()]);
          for (const key of allUpperKeys) {
            if (blocked.has(key)) continue;
            if (injectMap.has(key)) {
              expectedByUpper.set(key, injectMap.get(key)!);
              continue;
            }
            if (instanceMap.has(key)) {
              expectedByUpper.set(key, instanceMap.get(key)!);
              continue;
            }
            if (withAppImage && ["APPDIR", "APPIMAGE", "ARGV0", "OWD"].includes(key)) {
              continue;
            }
            if (withAppImage && ["PATH", "LD_LIBRARY_PATH", "XDG_DATA_DIRS", "QT_PLUGIN_PATH"].includes(key)) {
              expectedByUpper.set(
                key,
                baseMap
                  .get(key)!
                  .split(":")
                  .filter((p) => p !== mount && !p.startsWith(`${mount}/`))
                  .join(":"),
              );
              continue;
            }
            expectedByUpper.set(key, baseMap.get(key)!);
          }
          expect(outputByUpper).toStrictEqual(expectedByUpper);

          const pollutedSegments = withAppImage
            ? ["PATH", "LD_LIBRARY_PATH", "XDG_DATA_DIRS", "QT_PLUGIN_PATH"]
                .filter((k) => !blocked.has(k) && !instanceMap.has(k) && !injectMap.has(k) && outputByUpper.has(k))
                .flatMap((k) => {
                  const val = outputByUpper.get(k)!;
                  return val === "" ? [] : val.split(":");
                })
                .filter((seg) => seg === mount || seg.startsWith(`${mount}/`))
            : [];
          expect(pollutedSegments).toStrictEqual([]);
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

  it("handles whitespace-only inputs and non-escape backslashes inside double quotes", () => {
    expect(parseLaunchArgs("   \t\n  ")).toStrictEqual([]);
    expect(parseLaunchArgs('"\\a"')).toStrictEqual(["\\a"]);
  });
});

describe("P2: parseLaunchArgs properties", () => {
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

  it("handles whitespace-only inputs and non-escape backslashes inside double quotes", () => {
    expect(parseLaunchArgs("   \t\n  ")).toStrictEqual([]);
    expect(parseLaunchArgs('"\\a"')).toStrictEqual(["\\a"]);
  });
});
