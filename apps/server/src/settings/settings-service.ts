import { copyFile, lstat, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join } from "node:path";
import { Context, Effect, Layer, SubscriptionRef } from "effect";
import { ORPCError } from "@orpc/server";
import { defaultServerSettings, serverSettingsSchema, type SettingsPatch, type SettingsSnapshot } from "@workloom/contracts";
import { providerPaths } from "../providers/provider-host.ts";
import { loadServerSettings, settingsFilePath } from "./server-settings.ts";

async function size(path: string): Promise<number | null> {
  try {
    const stat = await lstat(path);
    if (!stat.isDirectory()) return stat.isFile() ? stat.size : 0;
    let bytes = 0;
    for (const item of await readdir(path)) {
      const child = await size(join(path, item));
      if (child === null) return null;
      bytes += child;
    }
    return bytes;
  } catch (e) { return e instanceof Error && "code" in e && e.code === "ENOENT" ? 0 : null; }
}

async function createSettings() {
  const path = settingsFilePath();
  const paths = providerPaths();
  const current = Effect.runSync(SubscriptionRef.make(await loadServerSettings(path, true)));
  const state = () => SubscriptionRef.getUnsafe(current);
  const publish = (next: ReturnType<typeof state>) => Effect.runPromise(SubscriptionRef.set(current, next));
  let tail = Promise.resolve();
  function serial<T>(action: () => Promise<T>) {
    const next = tail.then(action);
    tail = next.then(() => {}, () => {});
    return next;
  }
  async function get(): Promise<SettingsSnapshot> {
    const { settings, diagnostics } = structuredClone(state());
    for (const config of Object.values(settings.providerInstances)) {
      for (const env of config.environment ?? []) if (env.sensitive) { env.value = ""; env.valueRedacted = true; }
    }
    for (const gen of Object.values(settings.textGenerators)) gen.apiKey = "";
    for (const provider of Object.values(settings.secretProviders)) delete provider.config;
    const locations = { settings: path, stateDb: join(paths.stateDir,"host-state.db"), attachments: paths.attachmentsDir,
      scratch: join(paths.stateDir,"scratch"), worktrees: settings.worktreesDirectory || join(paths.baseDir,"worktrees") };
    const storage: SettingsSnapshot["storage"] = [];
    for (const id of Object.keys(locations) as (keyof typeof locations)[]) storage.push({ id, path: locations[id], bytes: await size(locations[id]) });
    const envLocks: Record<string,string> = {};
    for (const [key, env] of Object.entries({ settingsPath: "WORKLOOM_SETTINGS_PATH", baseDir: "WORKLOOM_HOME", stateDir: "WORKLOOM_STATE_DIR" })) if (process.env[env] !== undefined) envLocks[key] = env;
    return { settings, diagnostics, storage, meta: { settingsPath: path, schemaVersion: 1, envLocks } };
  }
  async function persist(settings: SettingsSnapshot["settings"]) {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const temp = path + "." + randomUUID() + ".tmp";
    try { await writeFile(temp, JSON.stringify(settings,null,2)+"\n", { mode: 0o600, flag: "wx" }); await rename(temp,path); }
    finally { await rm(temp,{force:true}); }
    await publish({ settings, diagnostics: [], corrupt: false });
  }
  const update = (patch: SettingsPatch) => serial(async () => {
    const disk = await loadServerSettings(path, true);
    if (disk.corrupt) { await publish(disk); throw new ORPCError("CONFLICT", { message: "设置文件损坏，请修复后重新加载或确认覆盖重置。" }); }
    if (patch.worktreesDirectory && !isAbsolute(patch.worktreesDirectory)) throw new ORPCError("BAD_REQUEST",{message:"工作树目录必须为绝对路径。"});
    for (const instance of Object.values(patch.providerInstances ?? {})) {
      if (instance.driver !== "codex" || !instance.config || typeof instance.config !== "object") continue;
      for (const [key, value] of Object.entries(instance.config)) {
        if (["binaryPath", "homePath", "shadowHomePath", "launchArgs"].includes(key) &&
            (typeof value !== "string" || value.length > 4096 || /[\0\r\n]/.test(value))) {
          throw new ORPCError("BAD_REQUEST", { message: "无效的 Codex 配置项：" + key });
        }
      }
    }
    const settings = { ...disk.settings, ...patch, workbench: { ...disk.settings.workbench, ...patch.workbench } };
    for (const [id, config] of Object.entries(patch.providerInstances ?? {})) for (const env of config.environment ?? []) if (env.valueRedacted) {
      const old = disk.settings.providerInstances[id]?.environment?.find(item => item.name === env.name && item.sensitive);
      if (!old) throw new ORPCError("BAD_REQUEST",{message:"无法找到原敏感值。"});
      env.value = old.value; env.sensitive = true; delete env.valueRedacted;
    }
    await persist(serverSettingsSchema.parse(settings));
    return get();
  });
  return { snapshot: () => state().settings, changes: SubscriptionRef.changes(current), get, update,
    reload: () => serial(async () => { await publish(await loadServerSettings(path, true)); return get(); }),
    overwriteDefaults: () => serial(async () => {
      if (!(await loadServerSettings(path, true)).corrupt) throw new ORPCError("CONFLICT",{message:"仅可覆盖损坏的设置文件。"});
      await copyFile(path,path+".corrupt-"+Date.now()+".bak",constants.COPYFILE_EXCL);
      await persist(structuredClone(defaultServerSettings)); return get();
    }) };
}
export class SettingsService extends Context.Service<SettingsService, Awaited<ReturnType<typeof createSettings>>>()("SettingsService") {}
export const settingsLayer = Layer.effect(SettingsService, Effect.promise(createSettings));
