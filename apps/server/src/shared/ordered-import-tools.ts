import type { ProviderThreadSnapshot, ProviderSessionToolCall } from "@workloom/provider-core";

// Only a Host adapter which can prove native call order certifies it. A generic
// snapshot array is a display list, not a verification sequence.
export const orderedImportTools = new WeakMap<ProviderThreadSnapshot, ReadonlyMap<ProviderSessionToolCall, number>>();
