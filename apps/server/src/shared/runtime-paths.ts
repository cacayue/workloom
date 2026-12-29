import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const hostResources = new URL(import.meta.filename.endsWith(".ts") ? "../../" : "../", import.meta.url);

export function runtimePaths(env = process.env, cwd = process.cwd()) {
  const baseDir = env.WORKLOOM_HOME ?? join(homedir(), ".workloom");
  const stateDir = resolve(env.WORKLOOM_STATE_DIR ?? join(baseDir, "state"));

  return {
    cwd,
    settingsPath: env.WORKLOOM_SETTINGS_PATH ?? join(baseDir, "settings.json"),
    dbPath: join(stateDir, "host-state.db"),
    baseDir,
    stateDir,
    providerStatusCacheDir: join(stateDir, "provider-status"),
    attachmentsDir: join(stateDir, "attachments"),
  };
}
