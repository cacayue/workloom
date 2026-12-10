import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { defaultServerSettings, serverSettingsSchema, type DiskSettings, type SettingsSnapshot } from "@workloom/contracts";
import { providerPaths } from "../providers/provider-host.ts";
import { ServerSettingsError } from "./errors.ts";

export function settingsFilePath() {
  return process.env.WORKLOOM_SETTINGS_PATH ?? join(providerPaths().baseDir, "settings.json");
}

async function readSettings(settingsPath: string) {
  const settings: DiskSettings = structuredClone(defaultServerSettings);
  const diagnostics: SettingsSnapshot["diagnostics"] = [];
  let rawDocument: Record<string, unknown> = {};
  let contents: string;
  try { contents = await readFile(settingsPath, "utf8"); }
  catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return { rawDocument, settings, diagnostics, corrupt: false };
    throw new ServerSettingsError({ operation: "read-file", settingsPath });
  }
  let raw;
  try { raw = JSON.parse(contents); }
  catch { raw = null; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    diagnostics.push({ field: settingsPath, message: "设置文件不是合法的 JSON 对象，请修复后重新加载。" });
    return { rawDocument, settings, diagnostics, corrupt: true, originalText: contents };
  }
  rawDocument = structuredClone(raw);
  for (const [key, schema] of Object.entries(serverSettingsSchema.shape)) {
    if (!Object.hasOwn(raw, key)) continue;
    if (key === "workbench" && raw.workbench && typeof raw.workbench === "object" && !Array.isArray(raw.workbench)) {
      for (const [field, validator] of Object.entries(serverSettingsSchema.shape.workbench.shape)) {
        if (!Object.hasOwn(raw.workbench, field)) continue;
        const parsed = validator.safeParse(raw.workbench[field]);
        if (parsed.success) Object.assign(settings.workbench, { [field]: parsed.data });
        else diagnostics.push({ field: "workbench." + field, message: "字段无效，已使用默认值。" });
      }
      continue;
    }
    if (key === "textGenerators" && raw[key] && typeof raw[key] === "object") {
      for (const config of Object.values(raw[key])) if (config && typeof config === "object") {
        if (!("apiKey" in config)) Object.assign(config, { apiKey: "" });
        if (!("enabled" in config)) Object.assign(config, { enabled: true });
      }
    }
    const parsed = schema.safeParse(raw[key]);
    if (parsed.success) Object.assign(settings, { [key]: parsed.data });
    else diagnostics.push({ field: key, message: "字段无效，已使用默认值。" });
  }
  return diagnostics.length ? { rawDocument, settings, diagnostics, corrupt: true, partialCorrupt: true, originalText: contents } : { rawDocument, settings, diagnostics, corrupt: false };
}

export function loadServerSettings(path?: string): Promise<DiskSettings>;
export function loadServerSettings(path: string, diagnostics: true): ReturnType<typeof readSettings>;
export async function loadServerSettings(path = settingsFilePath(), diagnostics = false) {
  const state = await readSettings(path);
  return diagnostics ? state : state.settings;
}
