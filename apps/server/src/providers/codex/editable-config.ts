import { editableProviderConfigSchema, type EditableProviderConfig } from "@workloom/contracts";
import type { EditableConfigParseResult } from "@workloom/provider-core";

export const CODEX_DRIVER_KIND = "codex";

export function parseCodexEditableConfig(raw: unknown): EditableConfigParseResult<EditableProviderConfig> {
  const result = editableProviderConfigSchema.safeParse(raw);
  return result.success ? { success: true, data: result.data } : { success: false, message: "Codex 设置字段无效，请检查配置文件。" };
}
