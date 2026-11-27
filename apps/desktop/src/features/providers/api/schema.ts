import { z } from "zod";
import { RUNTIME_MODES, type ProvidersListResponse, type ServerProvider } from "@workloom/contracts";

const string = z.string();
const bool = z.boolean();
const text = string.optional();
const flag = bool.optional();
const nullableText = string.nullable();
const strings = z.array(string);
const count = z.number().nonnegative();
const optionBase = { id: string, label: string, description: text };
const descriptors = z.array(z.discriminatedUnion("type", [
  z.object({ ...optionBase, type: z.literal("select"), currentValue: text,
    options: z.array(z.object({ ...optionBase, isDefault: flag })),
    promptInjectedValues: strings.optional(), role: z.literal("reasoning").optional() }),
  z.object({ ...optionBase, type: z.literal("boolean"), currentValue: flag }),
]));
const badge = z.literal("new").optional();
const models = z.array(z.object({ slug: string, name: string, shortName: text, subProvider: text,
  aliases: strings.optional(), badge, isCustom: bool, isDefault: flag, isLegacy: flag,
  supportsTextGeneration: flag, capabilities: z.object({ optionDescriptors: descriptors.optional() }).nullable() }));
const slashCommands = z.array(z.object({ name: string, description: text, input: z.object({ hint: string }).optional() }));
const skills = z.array(z.object({ name: string, description: text, path: string, scope: text, enabled: bool,
  displayName: text, shortDescription: text, userInvocationOnly: flag, userInvocable: flag }));
const compatibility = z.enum(["unknown", "supported", "graceful", "unsupported", "broken"]);
const usageLimits = z.object({ checkedAt: string, zeroSpendCap: flag, credentialFingerprint: text,
  windows: z.array(z.object({ id: string, kind: z.enum(["session","weekly","monthly","other"]), label: string,
    modelIds: strings.optional(), providerIds: strings.optional(), usedPercent: z.number().min(0),
    resetsAt: text, windowDurationMins: count.optional() })),
  resetCredits: z.object({ availableCount: count, nextExpiresAt: text, nextCreditId: text,
    options: z.array(z.object({ creditId: string, label: string, description: string, availableCount: count, expiresAt: text })).optional() }).optional(),
  externalUsage: z.object({ label: string, url: string }).optional(),
  unavailable: z.object({ reason: z.enum(["unsupported","probeFailed"]), message: text }).optional() });

const serverProviderSchema = z.object({
  instanceId: string, driver: string, displayName: text, accentColor: text, iconUrl: text, badgeLabel: text,
  continuation: z.object({ groupKey: string }).optional(), showInteractionModeToggle: flag, reportsContextWindow: flag,
  supportedRuntimeModes: z.array(z.enum(RUNTIME_MODES)).optional(), supportsConversationRollback: flag, supportsTextGeneration: flag,
  setup: z.object({ canAuthenticate: bool, canInstall: bool, documentationUrl: text }).optional(),
  nativeSessions: z.object({ canList: bool, canLoad: bool, canResume: bool, canDelete: flag }).optional(),
  configurableProviders: flag, runtimePaths: z.object({ homePath: string, shadowHomePath: nullableText }).optional(),
  enabled: bool, installed: bool, version: nullableText, installedVersion: nullableText.optional(),
  status: z.enum(["ready","warning","error","disabled"]),
  auth: z.object({ status: z.enum(["authenticated","unauthenticated","unknown"]), type: text, label: text, email: text,
    action: z.object({ elicitationId: string, url: string, message: string, createdAt: text, expiresAt: text }).optional(),
    canLogout: flag, subscriptionSharing: flag, profileId: text, workspaceId: text, endpoint: text }),
  checkedAt: string, message: text, availability: z.enum(["available","unavailable"]).optional(), unavailableReason: text,
  models, updateRequiredModels: z.array(z.object({ slug: string, name: string, badge, minVersion: string })).optional(),
  slashCommands, skills, workspaceSnapshots: z.array(z.object({ cwd: string, checkedAt: string, slashCommands,
    slashCommandsPending: flag, skills, optionDescriptors: descriptors.optional(), models: models.optional(), modelsPending: flag })).optional(),
  workspaceRescannedAt: text, usageLimits: usageLimits.optional(),
  versionAdvisory: z.object({ status: z.enum(["unknown","current","behind_latest"]), currentVersion: nullableText, latestVersion: nullableText,
    updateCommand: nullableText, canUpdate: bool, canInstallVersion: flag, checkedAt: nullableText, message: nullableText }).optional(),
  compatibilityAdvisory: z.object({ status: compatibility, latestVersionStatus: compatibility.optional(), message: nullableText,
    recommendedVersion: nullableText, recommendedRange: nullableText }).optional(),
  updateState: z.object({ status: z.enum(["idle","queued","running","succeeded","failed","unchanged"]), startedAt: nullableText,
    finishedAt: nullableText, message: nullableText, output: nullableText }).optional(),
  catalogDigest: text, loadedCatalogDigest: text,
}) satisfies z.ZodType<ServerProvider>;

export const providersListResponseSchema = z.object({ providers: z.array(serverProviderSchema) }) satisfies z.ZodType<ProvidersListResponse>;
