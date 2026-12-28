import { renameSync } from "node:fs";
import { compatibleConfig, replaceBindings } from "../shared/native-bindings.ts";
import { isDeepStrictEqual } from "node:util";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join } from "node:path";
import { Context, Effect, Layer, SubscriptionRef } from "effect";
import { ORPCError } from "@orpc/server";
import { defaultServerSettings, serverSettingsSchema, type DiskSettings, type SettingsPatch, type SettingsSnapshot } from "@workloom/contracts";
import { defaultEditableConfigResolver } from "../providers/default-editable-config.ts";
import type { ProviderDriverRegistry } from "../providers/driver-registry.ts";
import { runtimePaths } from "../shared/runtime-paths.ts";
import { loadServerSettings } from "./server-settings.ts";
import { makeStorageCache } from "./storage.ts";

function publicGenerators(generators: DiskSettings["textGenerators"]) {
  return Object.fromEntries(Object.entries(generators).map(([id, gen]) => [id, { ...gen, apiKey: "" as const }]));
}
function publicProviders(providers: DiskSettings["secretProviders"]) {
  return Object.fromEntries(Object.entries(providers).map(([id, { config: _config, ...provider }]) => [id, provider]));
}

export type EditableConfigResolver = Pick<ProviderDriverRegistry, "supportsEditableConfig" | "parseEditableConfig"> & Partial<Pick<ProviderDriverRegistry, "listDrivers">>;

function applyPatch(disk: { settings: DiskSettings; rawDocument: Record<string, unknown> }, input: SettingsPatch, resolver: EditableConfigResolver) {
    const patch = structuredClone(input);
    if (patch.worktreesDirectory && !isAbsolute(patch.worktreesDirectory)) {
      const message = "工作树目录必须为绝对路径。";
      throw new ORPCError("BAD_REQUEST", {
        message,
        data: { error: { code: "Http:InvalidInput", message, params: { reason: "worktreesDirectoryNotAbsolute" } } },
      });
    }
    if (patch.textGenerators && !isDeepStrictEqual(patch.textGenerators, publicGenerators(disk.settings.textGenerators)) ||
        patch.secretProviders && !isDeepStrictEqual(patch.secretProviders, publicProviders(disk.settings.secretProviders))) {
      throw new ORPCError("BAD_REQUEST", { message: "此接口不能修改密钥提供方或文本生成器。" });
    }
    const settings: DiskSettings = { ...disk.settings, ...patch, textGenerators: disk.settings.textGenerators, secretProviders: disk.settings.secretProviders, workbench: { ...disk.settings.workbench, ...patch.workbench } };
    if (patch.providerInstances) {
      settings.providerInstances = Object.fromEntries(Object.entries(patch.providerInstances).map(([id, { config, ...instance }]) => {
        const old = disk.settings.providerInstances[id];
        const stored = old?.driver === instance.driver ? old.config : undefined;
        if (config === undefined) return [id, { ...instance, ...(stored !== undefined && { config: stored }) }];
        if (!resolver.supportsEditableConfig(instance.driver) || (stored != null && (typeof stored !== "object" || Array.isArray(stored)))) {
          throw new ORPCError("BAD_REQUEST", { message: "此实例的配置不能通过桌面编辑。" });
        }
        return [id, { ...instance, config: { ...(stored as Record<string, unknown> | null | undefined), ...config } }];
      }));
    }
    for (const [id, config] of Object.entries(patch.providerInstances ?? {})) for (const env of config.environment ?? []) if (env.valueRedacted) {
      const old = disk.settings.providerInstances[id]?.environment?.find(item => item.name === env.name && item.sensitive);
      if (!old) throw new ORPCError("BAD_REQUEST",{message:"无法找到原敏感值。"});
      env.value = old.value; env.sensitive = true; delete env.valueRedacted;
    }
    const candidate = serverSettingsSchema.parse(settings);
    const raw = structuredClone(disk.rawDocument);
    for (const key of Object.keys(patch) as (keyof SettingsPatch)[]) {
      if (key === "schemaVersion" || key === "secretProviders" || key === "textGenerators" || key === "workbench" || !Object.hasOwn(candidate, key)) continue;
      raw[key] = candidate[key];
    }
    if (patch.workbench) raw.workbench = { ...(raw.workbench as object), ...patch.workbench };
    return { candidate, raw };
}

async function createSettings(defaultResolver: EditableConfigResolver = defaultEditableConfigResolver, paths = runtimePaths()) {
  const path = paths.settingsPath;
  const current = Effect.runSync(SubscriptionRef.make(await loadServerSettings(path, true)));
  const state = () => SubscriptionRef.getUnsafe(current);
  const publish = (next: ReturnType<typeof state>) => Effect.runPromise(SubscriptionRef.set(current, next));
  let tail = Promise.resolve();
  function serial<T>(action: () => Promise<T>) {
    const next = tail.then(action);
    tail = next.then(() => {}, () => {});
    return next;
  }
  const cachedSize = makeStorageCache();
  async function get(resolver = defaultResolver, refreshStorage = false): Promise<SettingsSnapshot> {
    const { settings, diagnostics, partialCorrupt } = structuredClone({ settings: state().settings, diagnostics: state().diagnostics, partialCorrupt: state().partialCorrupt });
    if (partialCorrupt) diagnostics.push({ field: path, message: "部分设置无效，已禁止保存。请修复文件后重新加载，或备份并重置。" });
    const providerInstances = Object.fromEntries(Object.entries(settings.providerInstances).map(([id, { config, ...instance }]) => {
      const editable = config !== undefined ? resolver.parseEditableConfig(instance.driver, config) : undefined;
      if (editable && !editable.success) diagnostics.push({ field: "providerInstances." + id, message: editable.message ?? "Provider 设置字段无效，请检查配置文件。" });
      return [id, { ...instance, ...(editable?.success && { config: editable.data }) }] as const;
    }));
    for (const config of Object.values(providerInstances)) {
      for (const env of config.environment ?? []) if (env.sensitive) { env.value = ""; env.valueRedacted = true; }
    }
    const textGenerators = publicGenerators(settings.textGenerators);
    settings.secretProviders = publicProviders(settings.secretProviders);
    const locations = { settings: path, stateDb: join(paths.stateDir,"host-state.db"), attachments: paths.attachmentsDir,
      scratch: join(paths.stateDir,"scratch"), worktrees: settings.worktreesDirectory || join(paths.baseDir,"worktrees") };
    const storage = await Promise.all((Object.keys(locations) as (keyof typeof locations)[]).map(id =>
      cachedSize(id, locations[id], refreshStorage)));
    const envLocks: Record<string,string> = {};
    for (const [key, env] of Object.entries({ settingsPath: "WORKLOOM_SETTINGS_PATH", baseDir: "WORKLOOM_HOME", stateDir: "WORKLOOM_STATE_DIR" })) if (process.env[env] !== undefined) envLocks[key] = env;
    return { settings: { ...settings, providerInstances, textGenerators }, diagnostics, storage, meta: { settingsPath: path, schemaVersion: 1, envLocks } };
  }
  function replacements(settings: DiskSettings, resolver: EditableConfigResolver) {
    const before = state().settings.providerInstances;
    const after = settings.providerInstances;
    const ids = new Set(Object.keys(before));
    if (!ids.size && Object.keys(after).length && resolver.listDrivers) {
      for (const { driverKind } of resolver.listDrivers()) ids.add(driverKind);
    }
    return [...ids].filter(id => !after[id] || !compatibleConfig(before[id] ?? { driver: id }, after[id]!));
  }
  async function persist(settings: DiskSettings, rawDocument: Record<string, unknown>, resolver: EditableConfigResolver) {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const temp = path + "." + randomUUID() + ".tmp";
    const replaced = replacements(settings, resolver);
    try {
      await writeFile(temp, JSON.stringify(rawDocument,null,2)+"\n", { mode: 0o600, flag: "wx" });
      replaceBindings(paths.stateDir, replaced, () => renameSync(temp, path));
    }
    finally { await rm(temp,{force:true}); }
    await publish({ rawDocument, settings, diagnostics: [], corrupt: false });
  }
  const update = (input: SettingsPatch, validate: (settings: DiskSettings, previous: DiskSettings) => void, resolver = defaultResolver) => serial(async () => {
    const disk = await loadServerSettings(path, true);
    if (disk.corrupt) { await publish(disk); throw new ORPCError("CONFLICT", { message: "设置文件损坏，请修复后重新加载或确认覆盖重置。" }); }
    const { candidate, raw } = applyPatch(disk, input, resolver);
    try { validate(candidate, disk.settings); }
    catch (error) { throw new ORPCError("BAD_REQUEST", { message: error instanceof Error ? error.message : "Provider 配置无效。" }); }
    await persist(candidate, raw, resolver);
    return get(resolver);
  });
  return { snapshot: () => state().settings, changes: SubscriptionRef.changes(current), get, update,
    reload: (resolver = defaultResolver) => serial(async () => {
      const disk = await loadServerSettings(path, true);
      if (!disk.corrupt) replaceBindings(paths.stateDir, replacements(disk.settings, resolver));
      await publish(disk);
      return get(resolver, true);
    }),
    overwriteDefaults: (resolver = defaultResolver) => serial(async () => {
      const disk = await loadServerSettings(path, true);
      if (!disk.corrupt || disk.originalText === undefined) throw new ORPCError("CONFLICT",{message:"仅可覆盖损坏的设置文件。"});
      await writeFile(path + ".corrupt-" + Date.now() + ".bak", disk.originalText, { mode: 0o600, flag: "wx" });
      await persist(structuredClone(defaultServerSettings), defaultServerSettings, resolver); return get(resolver);
    }) };
}
export class SettingsService extends Context.Service<SettingsService, Awaited<ReturnType<typeof createSettings>>>()("SettingsService") {}
export const makeSettingsLayer = (paths?: ReturnType<typeof runtimePaths>) => Layer.effect(SettingsService, Effect.promise(() => createSettings(undefined, paths)));
