import { editableProviderConfigSchema, type EditableProviderConfig, type ProviderDriverKind } from "@workloom/contracts";
import type { EditableConfigParseResult } from "@workloom/provider-core";
import { CODEX_DRIVER_KIND } from "./status-probe.ts";

export function parseCodexEditableConfig(raw: unknown): EditableConfigParseResult<EditableProviderConfig> {
  const result = editableProviderConfigSchema.safeParse(raw);
  return result.success ? { success: true, data: result.data } : { success: false, message: "Codex 设置字段无效，请检查配置文件。" };
}

export const defaultEditableConfigResolver = {
  supportsEditableConfig: (kind: ProviderDriverKind) => kind === CODEX_DRIVER_KIND,
  parseEditableConfig: (kind: ProviderDriverKind, raw: unknown) => kind === CODEX_DRIVER_KIND ? parseCodexEditableConfig(raw) : undefined,
};
