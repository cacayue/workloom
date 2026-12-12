import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { serverProviderSchema } from "./server-provider.ts";

const providerEditableFieldSchema = z.enum(["binaryPath", "homePath", "launchArgs", "customModels"]);

const providerDriverInfoSchema = z.object({
  driverKind: z.string(),
  displayName: z.string(),
  supportsMultipleInstances: z.boolean(),
  hasDefaultInstance: z.boolean(),
  editableFields: z.array(providerEditableFieldSchema),
  authGuidance: z.object({
    cliCommand: z.string().exactOptional(),
    documentationUrl: z.url({ protocol: /^https?$/ }).exactOptional(),
  }).exactOptional(),
});

export const providersListResponseSchema = z.object({
  providers: z.array(serverProviderSchema),
  drivers: z.array(providerDriverInfoSchema).exactOptional(),
});

export type ProviderEditableField = z.infer<typeof providerEditableFieldSchema>;
export type ProviderDriverInfo = DeepReadonly<z.infer<typeof providerDriverInfoSchema>>;
export type ProvidersListResponse = DeepReadonly<z.infer<typeof providersListResponseSchema>>;
