import type { ProviderCapabilities, ProviderInteractionMode } from "@workloom/contracts";

export function supportsInteraction(
  capabilities: Pick<ProviderCapabilities, "supportedInteractionModes">,
  mode: ProviderInteractionMode = "default",
) {
  return (capabilities.supportedInteractionModes ?? ["default"]).includes(mode);
}
