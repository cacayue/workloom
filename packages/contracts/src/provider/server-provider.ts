import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { acpRegistryUrlAuthActionSchema } from "./acp-registry.ts";
import { modelCapabilitiesSchema, providerOptionDescriptorSchema } from "./model.ts";
import { RUNTIME_POLICY_ENFORCEMENTS, RUNTIME_MODES } from "./provider-policy.ts";
import { serverProviderUsageLimitsSchema } from "./provider-usage-limits.ts";

const optionalText = z.string().exactOptional();
const optionalFlag = z.boolean().exactOptional();
const nullableText = z.string().nullable();
const optionalBadge = z.literal("new").exactOptional();

const slashCommandsSchema = z.array(z.object({
  name: z.string(),
  description: optionalText,
  input: z.object({ hint: z.string() }).exactOptional(),
}));

const skillsSchema = z.array(z.object({
  name: z.string(),
  description: optionalText,
  path: z.string(),
  scope: optionalText,
  enabled: z.boolean(),
  displayName: optionalText,
  shortDescription: optionalText,
  // Claude disable-model-invocation: only users can invoke; composers must offer a slash command.
  userInvocationOnly: optionalFlag,
  // Claude user-invocable:false: only agents can invoke; composers must hide the slash command.
  userInvocable: optionalFlag,
}));

const modelsSchema = z.array(z.object({
  slug: z.string(),
  name: z.string(),
  shortName: optionalText,
  subProvider: optionalText,
  aliases: z.array(z.string()).exactOptional(),
  badge: optionalBadge,
  isCustom: z.boolean(),
  isDefault: optionalFlag,
  isLegacy: optionalFlag,
  // Absent means the model supports application text generation.
  supportsTextGeneration: optionalFlag,
  capabilities: modelCapabilitiesSchema.nullable(),
}));

const compatibilityStatusSchema = z.enum(["unknown", "supported", "graceful", "unsupported", "broken"]);

export const serverProviderSchema = z.object({
  // Only instanceId is stable enough for provider routing.
  instanceId: z.string(),
  driver: z.string(),
  displayName: optionalText,
  accentColor: optionalText,
  // Validate driver-supplied remote icons against the driver's trusted origin.
  iconUrl: optionalText,
  badgeLabel: optionalText,
  continuation: z.object({ groupKey: z.string() }).exactOptional(),
  showInteractionModeToggle: optionalFlag,
  reportsContextWindow: optionalFlag,
  runtimePolicyEnforcement: z.enum(RUNTIME_POLICY_ENFORCEMENTS).exactOptional(),
  supportedRuntimeModes: z.array(z.enum(RUNTIME_MODES)).exactOptional(),
  supportsConversationRollback: optionalFlag,
  supportsSteer: optionalFlag,
  // Application text generation is separate from running a conversation turn.
  supportsTextGeneration: optionalFlag,
  setup: z.object({
    canAuthenticate: z.boolean(),
    canInstall: z.boolean(),
    documentationUrl: optionalText,
  }).exactOptional(),
  nativeSessions: z.object({
    canList: z.boolean(),
    canLoad: z.boolean(),
    canResume: z.boolean(),
    canDelete: optionalFlag,
  }).exactOptional(),
  configurableProviders: optionalFlag,
  runtimePaths: z.object({ homePath: z.string(), shadowHomePath: nullableText }).exactOptional(),
  enabled: z.boolean(),
  installed: z.boolean(),
  version: nullableText,
  // Null means unknown; absence keeps legacy snapshots on version.
  installedVersion: nullableText.exactOptional(),
  status: z.enum(["ready", "warning", "error", "disabled"]),
  auth: z.object({
    status: z.enum(["authenticated", "unauthenticated", "unknown"]),
    type: optionalText,
    label: optionalText,
    email: optionalText,
    action: acpRegistryUrlAuthActionSchema.exactOptional(),
    canLogout: optionalFlag,
    subscriptionSharing: optionalFlag,
    profileId: optionalText,
    workspaceId: optionalText,
    // Origin of the custom endpoint the instance sends its requests to.
    endpoint: optionalText,
  }),
  checkedAt: z.string(),
  message: optionalText,
  // Unavailable snapshots must set installed and enabled false.
  availability: z.enum(["available", "unavailable"]).exactOptional(),
  unavailableReason: optionalText,
  models: modelsSchema,
  // Kept apart from models so older clients never offer them.
  updateRequiredModels: z.array(z.object({
    slug: z.string(),
    name: z.string(),
    badge: optionalBadge,
    minVersion: z.string(),
  })).exactOptional(),
  slashCommands: slashCommandsSchema,
  skills: skillsSchema,
  workspaceSnapshots: z.array(z.object({
    cwd: z.string(),
    checkedAt: z.string(),
    slashCommands: slashCommandsSchema,
    slashCommandsPending: optionalFlag,
    skills: skillsSchema,
    optionDescriptors: z.array(providerOptionDescriptorSchema).exactOptional(),
    // Absent means use the provider's machine models.
    models: modelsSchema.exactOptional(),
    modelsPending: optionalFlag,
  })).exactOptional(),
  // A changed stamp invalidates fetched workspace snapshots for this provider.
  workspaceRescannedAt: optionalText,
  usageLimits: serverProviderUsageLimitsSchema.exactOptional(),
  versionAdvisory: z.object({
    status: z.enum(["unknown", "current", "behind_latest"]),
    currentVersion: nullableText,
    latestVersion: nullableText,
    updateCommand: nullableText,
    canUpdate: z.boolean(),
    canInstallVersion: optionalFlag,
    checkedAt: nullableText,
    message: nullableText,
  }).exactOptional(),
  compatibilityAdvisory: z.object({
    status: compatibilityStatusSchema,
    latestVersionStatus: compatibilityStatusSchema.exactOptional(),
    message: nullableText,
    recommendedVersion: nullableText,
    recommendedRange: nullableText,
  }).exactOptional(),
  updateState: z.object({
    status: z.enum(["idle", "queued", "running", "succeeded", "failed", "unchanged"]),
    startedAt: nullableText,
    finishedAt: nullableText,
    message: nullableText,
    output: nullableText,
  }).exactOptional(),
  // Clients that request a digest load the machine commands and skills with their next cwd snapshot.
  catalogDigest: optionalText,
});

export type ServerProvider = DeepReadonly<z.infer<typeof serverProviderSchema>>;
export type ServerProviderContinuation = NonNullable<ServerProvider["continuation"]>;
export type ServerProviderSlashCommand = ServerProvider["slashCommands"][number];
export type ServerProviderSlashCommandInput = NonNullable<ServerProviderSlashCommand["input"]>;
export type ServerProviderSkill = ServerProvider["skills"][number];
export type ServerProviderModel = ServerProvider["models"][number];
export type ServerProviderWorkspaceSnapshot = NonNullable<ServerProvider["workspaceSnapshots"]>[number];
export type ServerProviderState = ServerProvider["status"];
export type ServerProviderAuth = ServerProvider["auth"];
export type ServerProviderAuthStatus = ServerProviderAuth["status"];
export type ServerProviderAvailability = NonNullable<ServerProvider["availability"]>;
export type ServerProviderUpdateRequiredModel = NonNullable<ServerProvider["updateRequiredModels"]>[number];
export type ServerProviderVersionAdvisory = NonNullable<ServerProvider["versionAdvisory"]>;
export type ServerProviderVersionAdvisoryStatus = ServerProviderVersionAdvisory["status"];
export type ServerProviderUpdateState = NonNullable<ServerProvider["updateState"]>;
export type ServerProviderUpdateStatus = ServerProviderUpdateState["status"];
export type ServerProviderCompatibilityAdvisory = NonNullable<ServerProvider["compatibilityAdvisory"]>;
export type ServerProviderCompatibilityStatus = ServerProviderCompatibilityAdvisory["status"];
