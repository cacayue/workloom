import type { ProviderCapabilities } from "@workloom/contracts";

export function isMcpReachable(capabilities: ProviderCapabilities) {
  return capabilities.supportsMcpConfig === true && capabilities.mcpToolsReachable === true;
}
