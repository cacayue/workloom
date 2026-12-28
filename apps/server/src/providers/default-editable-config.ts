import type { ProviderDriverKind } from "@workloom/contracts";
import { CODEX_DRIVER_KIND, parseCodexEditableConfig } from "./codex/editable-config.ts";

// Standalone settings callers historically expose only the built-in Codex fields.
export const defaultEditableConfigResolver = {
  supportsEditableConfig: (kind: ProviderDriverKind) => kind === CODEX_DRIVER_KIND,
  parseEditableConfig: (kind: ProviderDriverKind, raw: unknown) => kind === CODEX_DRIVER_KIND ? parseCodexEditableConfig(raw) : undefined,
};
