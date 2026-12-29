import { oc } from "@orpc/contract";
import { z } from "zod";
import { modelCapabilitiesSchema } from "../provider/model.ts";
import { settingsShape } from "./server-settings.ts";

const wire = settingsShape(z.string().regex(/\S/), z.string()).shape;
const instance = wire.providerInstances.valueType.omit({ config: true });
const pathOrArgs = z.string().max(4096).regex(/^[^\0\r\n]*$/);
export const editableProviderConfigSchema = z.object({
  binaryPath: pathOrArgs.exactOptional(), homePath: pathOrArgs.exactOptional(), launchArgs: pathOrArgs.exactOptional(),
  customModels: z.array(z.union([z.string().regex(/\S/), z.object({
    slug: z.string().regex(/\S/), name: z.string().regex(/\S/).exactOptional(),
    capabilities: modelCapabilitiesSchema.exactOptional(),
  })])).exactOptional(),
});
export type EditableProviderConfig = z.infer<typeof editableProviderConfigSchema>;
const publicInstance = instance.extend({ config: editableProviderConfigSchema.strict().exactOptional() }).strict();
const publicSettings = z.object({
  schemaVersion: wire.schemaVersion, workbench: wire.workbench,
  continueThreadsAfterRestart: wire.continueThreadsAfterRestart, worktreesDirectory: wire.worktreesDirectory,
  defaultModelSelection: wire.defaultModelSelection, defaultCrewId: wire.defaultCrewId, defaultRuntimeMode: wire.defaultRuntimeMode,
  defaultThreadEnvMode: wire.defaultThreadEnvMode, newWorktreesStartFromOrigin: wire.newWorktreesStartFromOrigin,
  defaultProjectScripts: wire.defaultProjectScripts, providerModelPreferences: wire.providerModelPreferences,
  projectOverrides: wire.projectOverrides, automaticGitFetchInterval: wire.automaticGitFetchInterval,
  providerHealthRefreshInterval: wire.providerHealthRefreshInterval,
  textGenerators: z.record(wire.textGenerators.keyType, wire.textGenerators.valueType.extend({ apiKey: z.literal("") })),
  providerInstances: z.record(wire.providerInstances.keyType, publicInstance),
  secretProviders: z.record(wire.secretProviders.keyType, wire.secretProviders.valueType.omit({ config: true }).strict()),
});
const result = z.object({
  settings: publicSettings,
  meta: z.object({ settingsPath: z.string(), schemaVersion: z.literal(1), envLocks: z.record(z.string(), z.string()) }),
  diagnostics: z.array(z.object({ field: z.string(), message: z.string() })),
  storage: z.array(z.object({
    id: z.enum(["settings", "stateDb", "attachments", "scratch", "worktrees"]),
    path: z.string(),
    bytes: z.number().nullable(),
    status: z.enum(["measuring", "ready", "missing", "unavailable"]).exactOptional(),
  })),
});
function exactPatch<S extends z.ZodRawShape>(shape: S) {
  const fields = Object.fromEntries(Object.entries(shape).map(([key, field]) => [key, z.exactOptional(field)])) as {
    [K in keyof S]: z.ZodExactOptional<S[K]>;
  };
  return z.strictObject(fields);
}
const patch = exactPatch({
  ...publicSettings.shape,
  workbench: exactPatch(wire.workbench.shape),
});
const api = oc.route({ inputStructure: "detailed" });
export const settingsContract = {
  get: api.route({ method: "GET", path: "/api/settings" }).output(result),
  update: api.route({ method: "PATCH", path: "/api/settings" }).input(z.object({ body: patch })).output(result),
  reload: api.route({ method: "POST", path: "/api/settings/reload" }).output(result),
  overwriteDefaults: api.route({ method: "POST", path: "/api/settings/overwrite-defaults" }).input(z.object({ body: z.object({ confirm: z.literal(true) }) })).output(result),
  resetWorkbench: api.route({ method: "POST", path: "/api/settings/reset-workbench" }).output(result),
};
export type SettingsPatch = z.infer<typeof patch>;
export type SettingsSnapshot = z.infer<typeof result>;
