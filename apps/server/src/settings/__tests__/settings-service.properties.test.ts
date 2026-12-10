import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Effect, Layer } from "effect";
import { defaultServerSettings, type SettingsPatch } from "@workloom/contracts";
import { loadServerSettings } from "../server-settings.ts";
import { SettingsService, settingsLayer } from "../settings-service.ts";

const runWithSettingsEnv = async <A>(
  dir: string,
  settingsPath: string,
  effect: Effect.Effect<A, unknown, SettingsService>,
): Promise<A> => {
  const prevSettingsPath = process.env.WORKLOOM_SETTINGS_PATH;
  const prevHome = process.env.WORKLOOM_HOME;
  const prevState = process.env.WORKLOOM_STATE_DIR;
  process.env.WORKLOOM_SETTINGS_PATH = settingsPath;
  process.env.WORKLOOM_HOME = dir;
  process.env.WORKLOOM_STATE_DIR = join(dir, "state");
  try {
    return await Effect.runPromise(
      effect.pipe(Effect.provide(settingsLayer.pipe(Layer.orDie))),
    );
  } finally {
    if (prevSettingsPath === undefined) delete process.env.WORKLOOM_SETTINGS_PATH;
    else process.env.WORKLOOM_SETTINGS_PATH = prevSettingsPath;
    if (prevHome === undefined) delete process.env.WORKLOOM_HOME;
    else process.env.WORKLOOM_HOME = prevHome;
    if (prevState === undefined) delete process.env.WORKLOOM_STATE_DIR;
    else process.env.WORKLOOM_STATE_DIR = prevState;
  }
};

const safeKeyArb = fc
  .stringMatching(/^x_[a-z0-9_]{1,10}$/)
  .filter((k) => !["__proto__", "constructor", "prototype"].includes(k));

const unknownJsonValueArb = fc.oneof(
  fc.string({ maxLength: 20 }),
  fc.integer({ min: -1000, max: 1000 }),
  fc.boolean(),
  fc.array(fc.string({ maxLength: 10 }), { maxLength: 4 }),
  fc.dictionary(safeKeyArb, fc.oneof(fc.string({ maxLength: 10 }), fc.integer()), {
    maxKeys: 3,
    noNullPrototype: true,
  }),
);

const secretStringArb = fc.stringMatching(/^sec_[a-zA-Z0-9]{4,16}$/);

describe("P3: server-settings & SettingsService lens laws", () => {
  it("preserves unknown top-level & workbench fields, redacts get(), conserves all 3 secret classes without mutating patch", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.dictionary(safeKeyArb, unknownJsonValueArb, { minKeys: 1, maxKeys: 4, noNullPrototype: true }),
        fc.dictionary(safeKeyArb, unknownJsonValueArb, { minKeys: 1, maxKeys: 4, noNullPrototype: true }),
        secretStringArb,
        secretStringArb,
        secretStringArb,
        secretStringArb,
        fc.constantFrom("dark", "light" as const),
        fc.constantFrom("steer", "queue" as const),
        fc.boolean(),
        fc.integer({ min: 5000, max: 60000 }),
        async (
          unknownTop,
          unknownWorkbench,
          envSecret,
          codexOpaqueSecret,
          genApiKey,
          providerConfigSecret,
          nextTheme,
          nextFollowUp,
          nextContinue,
          nextFetchInterval,
        ) => {
          const dir = mkdtempSync(join(tmpdir(), "workloom-p3-"));
          const settingsPath = join(dir, "settings.json");
          try {
            const initialDisk = {
              ...structuredClone(defaultServerSettings),
              ...unknownTop,
              workbench: {
                ...defaultServerSettings.workbench,
                ...unknownWorkbench,
              },
              providerInstances: {
                codexMain: {
                  driver: "codex",
                  displayName: "Codex Main",
                  enabled: true,
                  config: {
                    binaryPath: "/usr/bin/codex",
                    opaqueHidden: codexOpaqueSecret,
                  },
                  environment: [
                    { name: "CODEX_SECRET", value: envSecret, sensitive: true },
                    {
                      name: "VAULT_REF",
                      value: { provider: "vaultMain", reference: "secret/key" },
                      sensitive: true,
                    },
                    { name: "PUBLIC_OPT", value: "visible", sensitive: false },
                  ],
                },
                piAux: {
                  driver: "pi",
                  displayName: "Pi Aux",
                  enabled: true,
                  config: { authSecret: providerConfigSecret },
                },
              },
              textGenerators: {
                genMain: {
                  kind: "openaiCompatible",
                  label: "Gen",
                  baseUrl: "https://api.example.com",
                  apiKey: genApiKey,
                  enabled: true,
                },
              },
              secretProviders: {
                vaultMain: {
                  kind: "env",
                  label: "Env Vault",
                  config: { rootToken: providerConfigSecret },
                },
              },
            };
            writeFileSync(settingsPath, JSON.stringify(initialDisk, null, 2), "utf8");

            await runWithSettingsEnv(
              dir,
              settingsPath,
              Effect.gen(function* () {
                const service = yield* SettingsService;
                const redactedSnap = yield* Effect.promise(() => service.get());

                // 1. get() must NOT leak any plaintext secrets
                const serializedGet = JSON.stringify(redactedSnap);
                expect(serializedGet).not.toContain(envSecret);
                expect(serializedGet).not.toContain(codexOpaqueSecret);
                expect(serializedGet).not.toContain(genApiKey);
                expect(serializedGet).not.toContain(providerConfigSecret);
                expect(redactedSnap.settings.textGenerators.genMain?.apiKey).toBe("");
                expect("config" in (redactedSnap.settings.secretProviders.vaultMain ?? {})).toBe(
                  false,
                );
                const redEnv = redactedSnap.settings.providerInstances.codexMain?.environment;
                expect(redEnv?.[0]?.value).toBe("");
                expect(redEnv?.[0]?.valueRedacted).toBe(true);
                expect(redEnv?.[1]?.value).toBe("");
                expect(redEnv?.[1]?.valueRedacted).toBe(true);
                expect(redEnv?.[2]?.value).toBe("visible");

                // 2. Build patch from redacted get() snapshot changing only unrelated fields
                const patch: SettingsPatch = {
                  ...structuredClone(redactedSnap.settings),
                  continueThreadsAfterRestart: nextContinue,
                  automaticGitFetchInterval: nextFetchInterval,
                  workbench: {
                    ...redactedSnap.settings.workbench,
                    theme: nextTheme,
                    followUpBehavior: nextFollowUp,
                  },
                };
                const patchBefore = structuredClone(patch);

                const updated = yield* Effect.promise(() => service.update(patch, () => {}));

                // Caller patch must have ZERO in-place mutation
                expect(isDeepStrictEqual(patch, patchBefore)).toBe(true);
                expect(updated.settings.workbench.theme).toBe(nextTheme);
                expect(updated.settings.workbench.followUpBehavior).toBe(nextFollowUp);
                expect(updated.settings.continueThreadsAfterRestart).toBe(nextContinue);
                expect(updated.settings.automaticGitFetchInterval).toBe(nextFetchInterval);
              }),
            );

            // 3. Inspect persisted raw JSON + reload via loadServerSettings
            const persistedRaw = JSON.parse(readFileSync(settingsPath, "utf8")) as Record<
              string,
              unknown
            >;
            for (const [k, v] of Object.entries(unknownTop)) {
              expect(persistedRaw[k]).toStrictEqual(v);
            }
            const persistedWorkbench = persistedRaw.workbench as Record<string, unknown>;
            for (const [k, v] of Object.entries(unknownWorkbench)) {
              expect(persistedWorkbench[k]).toStrictEqual(v);
            }

            const reloaded = await loadServerSettings(settingsPath, true);
            expect(reloaded.corrupt).toBe(false);
            expect(reloaded.settings.continueThreadsAfterRestart).toBe(nextContinue);
            expect(reloaded.settings.automaticGitFetchInterval).toBe(nextFetchInterval);
            expect(reloaded.settings.workbench.theme).toBe(nextTheme);
            expect(reloaded.settings.workbench.followUpBehavior).toBe(nextFollowUp);
            expect(reloaded.settings.textGenerators.genMain?.apiKey).toBe(genApiKey);
            expect(reloaded.settings.secretProviders.vaultMain?.config).toStrictEqual({
              rootToken: providerConfigSecret,
            });
            expect(reloaded.settings.providerInstances.codexMain?.environment).toStrictEqual([
              { name: "CODEX_SECRET", value: envSecret, sensitive: true },
              {
                name: "VAULT_REF",
                value: { provider: "vaultMain", reference: "secret/key" },
                sensitive: true,
              },
              { name: "PUBLIC_OPT", value: "visible", sensitive: false },
            ]);
            expect(reloaded.settings.providerInstances.codexMain?.config).toStrictEqual({
              binaryPath: "/usr/bin/codex",
              opaqueHidden: codexOpaqueSecret,
            });
            expect(reloaded.settings.providerInstances.piAux?.config).toStrictEqual({
              authSecret: providerConfigSecret,
            });
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        },
      ),
      { seed: 28303, numRuns: 20 },
    );
  });

  it("does not block get() or update() on large worktrees directory scanning", async () => {
    const dir = mkdtempSync(join(tmpdir(), "workloom-p3-noblock-"));
    const settingsPath = join(dir, "settings.json");
    const worktreesDir = join(dir, "worktrees");
    try {
      mkdirSync(worktreesDir, { recursive: true });
      for (let i = 0; i < 20; i++) {
        const sub = join(worktreesDir, `repo-${i}`);
        mkdirSync(sub, { recursive: true });
        for (let j = 0; j < 25; j++) {
          writeFileSync(join(sub, `file-${j}.txt`), "payload");
        }
      }
      writeFileSync(
        settingsPath,
        JSON.stringify({ ...defaultServerSettings, worktreesDirectory: worktreesDir }),
        "utf8",
      );

      await runWithSettingsEnv(
        dir,
        settingsPath,
        Effect.gen(function* () {
          const service = yield* SettingsService;
          const t0 = performance.now();
          const snap = yield* Effect.promise(() => service.get());
          const getMs = performance.now() - t0;

          const t1 = performance.now();
          const updated = yield* Effect.promise(() =>
            service.update({ continueThreadsAfterRestart: true }, () => {}),
          );
          const updateMs = performance.now() - t1;

          expect(snap.storage.some((s) => s.id === "worktrees")).toBe(true);
          expect(updated.settings.continueThreadsAfterRestart).toBe(true);
          // First get() kicks off async background scan and returns immediately with null or cached bytes
          expect(getMs).toBeLessThan(200);
          expect(updateMs).toBeLessThan(200);
        }),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
