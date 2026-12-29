import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import { DEFAULT_RUNTIME_MODE, RUNTIME_MODES } from "../provider/provider-policy.ts";
import { THREAD_ENV_MODES } from "../workspace/environment.ts";

export function settingsShape(text: z.ZodString, directory: z.ZodString) {
  const slug = text.max(64).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/);
  const secret = z.union([z.string(), z.object({ provider: text, reference: text })]);
  const envMode = z.enum(THREAD_ENV_MODES).nullable();
  const model = modelSelectionSchema.extend({ instanceId: slug, model: text }).nullable();
  const runtime = z.enum(RUNTIME_MODES);
  const flag = z.boolean().exactOptional();
  const workbench = z.object({
    localePreference: z.enum(["system", "zh-Hans", "en"]), theme: z.enum(["dark", "light"]),
    crewRouting: z.enum(["free", "prefer", "only"]).exactOptional(),
    followUpBehavior: z.enum(["steer", "queue"]), collapseLongReplies: z.boolean(),
    sidebarProjectSort: z.enum(["pinned_recent", "recent", "name"]), sidebarRunningGroup: z.boolean(),
  });
  const preferences = z.object({ defaultModelSelection: model, favoriteModels: z.array(text), hiddenModels: z.array(text) });
  const defaultCrewId = text.nullable().exactOptional();
  const overrides = z.object({ defaultBaseBranch: text.min(1).exactOptional(), defaultCrewId, defaultModelSelection: model.exactOptional(), defaultThreadEnvMode: envMode.exactOptional(), defaultRuntimeMode: runtime.nullable().exactOptional() });
  return z.object({
    schemaVersion: z.literal(1), workbench, continueThreadsAfterRestart: z.boolean(),
    worktreesDirectory: directory.max(4096).regex(/^[^\x00\r\n]*$/), defaultModelSelection: model, defaultCrewId,
    defaultRuntimeMode: runtime, defaultThreadEnvMode: envMode, newWorktreesStartFromOrigin: z.boolean(),
    defaultProjectScripts: z.array(z.object({ id: text, name: text, command: text, runOnWorktreeCreate: z.boolean(), runOnSettle: flag, stopOnSettle: flag, async: flag, previewUrl: text.exactOptional(), autoOpenPreview: flag })),
    providerInstances: z.record(slug, z.object({ driver: slug, displayName: text.exactOptional(), accentColor: text.exactOptional(), enabled: flag, config: z.unknown().exactOptional(),
      environment: z.array(z.object({ name: text.regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/), value: secret, sensitive: z.boolean(), valueRedacted: flag })).exactOptional() })),
    providerModelPreferences: z.record(slug, preferences), projectOverrides: z.record(text, overrides),
    textGenerators: z.record(slug, z.object({ kind: z.enum(["openaiCompatible", "anthropic"]), label: text.exactOptional(), baseUrl: z.url({ protocol: /^https?$/ }).max(2048).refine(s => { const u = new URL(s); return !u.username && !u.password && !u.search && !u.hash; }), apiKey: secret, enabled: z.boolean() })),
    secretProviders: z.record(text, z.object({ kind: text, label: text, config: z.unknown().exactOptional() })),
    automaticGitFetchInterval: z.number().int().positive(), providerHealthRefreshInterval: z.number().int().positive(),
  });
}

// Keep legacy disk normalization outside the JSON transport.
export const serverSettingsSchema = settingsShape(z.string().trim().min(1), z.string().trim());
export const defaultServerSettings = {
  schemaVersion: 1, workbench: { crewRouting: "prefer", localePreference: "system", theme: "dark", followUpBehavior: "steer", collapseLongReplies: false, sidebarProjectSort: "pinned_recent", sidebarRunningGroup: true },
  continueThreadsAfterRestart: false, worktreesDirectory: "", defaultModelSelection: null, defaultRuntimeMode: DEFAULT_RUNTIME_MODE,
  defaultThreadEnvMode: null, newWorktreesStartFromOrigin: true, defaultProjectScripts: [], providerInstances: {}, textGenerators: {}, secretProviders: {},
  providerModelPreferences: {}, projectOverrides: {}, automaticGitFetchInterval: 30000, providerHealthRefreshInterval: 300000,
} satisfies z.infer<typeof serverSettingsSchema>;
export type WorkbenchSettings = DiskSettings["workbench"];
export type ProviderModelPreferences = DeepReadonly<DiskSettings["providerModelPreferences"][string]>;
export type ProjectExecutionOverrides = DeepReadonly<DiskSettings["projectOverrides"][string]>;
export type DiskSettings = z.infer<typeof serverSettingsSchema>;
type CompleteSettings = DeepReadonly<DiskSettings>;
type Extensions = "schemaVersion" | "workbench" | "providerModelPreferences" | "projectOverrides" | "automaticGitFetchInterval" | "providerHealthRefreshInterval";
export type ServerSettings = Omit<CompleteSettings, Extensions> & Partial<Pick<CompleteSettings, Extensions>>;
