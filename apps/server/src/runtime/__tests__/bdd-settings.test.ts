import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defaultServerSettings, type SettingsPatch } from "@workloom/contracts";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { makeSettingsLayer, SettingsService } from "../../settings/settings-service.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";

const paths = runtimePaths();
const open = () => Effect.runPromise(Effect.gen(function* () { return yield* SettingsService; }).pipe(Effect.provide(makeSettingsLayer(paths))));

it("reads saved workbench preferences and project defaults in a fresh settings service", async () => {
  const privateFields = {
    x_extension: { retained: true },
    providerInstances: { main: { driver: "codex", enabled: true, environment: [
      { name: "TEST_VALUE", value: "env-fixture", sensitive: true },
    ] } },
    textGenerators: { sample: { kind: "openaiCompatible", baseUrl: "https://example.invalid", apiKey: "key-fixture", enabled: true } },
    secretProviders: { sample: { kind: "env", label: "Sample", config: { value: "opaque-fixture" } } },
  };
  writeFileSync(paths.settingsPath, JSON.stringify({ ...defaultServerSettings, ...privateFields }));
  const service = await open();
  const publicSettings = (await service.get()).settings;
  expect(publicSettings.providerInstances.main?.environment?.[0]?.value).toBe("");
  expect(publicSettings.textGenerators.sample?.apiKey).toBe("");
  expect(publicSettings.secretProviders.sample).not.toHaveProperty("config");
  const patch = {
    workbench: { theme: "light" },
    projectOverrides: { project: { defaultRuntimeMode: "read-only" } },
  } satisfies SettingsPatch;
  await service.update({ ...publicSettings, ...patch }, () => {});
  expect(JSON.parse(readFileSync(paths.settingsPath, "utf8"))).toMatchObject(privateFields);
  expect((await (await open()).get()).settings).toMatchObject(patch);
});

it("diagnoses corrupt JSON and preserves the original through explicit reset", async () => {
  const original = '{"workbench":';
  writeFileSync(paths.settingsPath, original);
  const service = await open();
  expect((await service.get()).diagnostics).toContainEqual({
    field: paths.settingsPath, message: expect.stringContaining("JSON"),
  });
  await expect(service.update({ workbench: { theme: "light" } }, () => {})).rejects.toMatchObject({ code: "CONFLICT" });
  expect(readFileSync(paths.settingsPath, "utf8")).toBe(original);
  await service.overwriteDefaults();
  const backups = readdirSync(paths.baseDir).filter(name => name.startsWith("settings.json.corrupt-"));
  expect(backups).toHaveLength(1);
  expect(readFileSync(join(paths.baseDir, backups[0]!), "utf8")).toBe(original);
  expect(await (await open()).get()).toMatchObject({ settings: defaultServerSettings, diagnostics: [] });
});
