import { eventIterator, oc } from "@orpc/contract";
import { z } from "zod";
import { RUNTIME_MODES } from "../provider/provider-policy.ts";
import { modelSelectionSchema, type ModelSelection } from "../provider/model-selection.ts";
import { errorEnvelopeSchema } from "../shared/error.ts";
import type { DeepReadonly } from "../shared/primitives.ts";

const timestamp = z.iso.datetime({ offset: true });
const nonBlank = z.string().regex(/\S/);

export const presetSkillRefSchema = z.object({
  name: nonBlank,
  scope: nonBlank.exactOptional(),
  path: nonBlank.exactOptional(),
});
export type PresetSkillRef = DeepReadonly<z.infer<typeof presetSkillRefSchema>>;

export const presetRepairPathSchema = z.object({
  kind: z.literal("open_settings_presets"),
  presetId: nonBlank.exactOptional(),
  crewId: nonBlank.exactOptional(),
  reason: nonBlank,
});
export type PresetRepairPath = DeepReadonly<z.infer<typeof presetRepairPathSchema>>;

const presetSelectionSchema = modelSelectionSchema.extend({
  instanceId: nonBlank,
  model: nonBlank,
});

export const presetRuntimeModeSchema = z.enum(RUNTIME_MODES);

export const agentPresetSchema = z.object({
  runtimeMode: presetRuntimeModeSchema.exactOptional(),
  runtimeModeReselectionRequired: z.literal(true).exactOptional(),
  id: nonBlank,
  name: nonBlank,
  description: z.string(),
  selection: presetSelectionSchema,
  skills: z.array(presetSkillRefSchema).exactOptional(),
  prompt: z.string().exactOptional(),
  refs: z.array(nonBlank).exactOptional(),
  // Absent or null means user-global visibility; a projectId limits discovery to that project.
  projectId: nonBlank.nullable().exactOptional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type AgentPreset = DeepReadonly<z.infer<typeof agentPresetSchema>>;

export const saveAgentPresetBodySchema = z.object({
  // Omit to keep an existing value; null explicitly clears it.
  runtimeMode: presetRuntimeModeSchema.nullable().exactOptional(),
  // Omit id to create with a Host-generated ID; pass id only to update an existing preset (missing id rejects with NOT_FOUND).
  id: nonBlank.exactOptional(),
  name: nonBlank,
  description: z.string(),
  selection: presetSelectionSchema,
  skills: z.array(presetSkillRefSchema).exactOptional(),
  prompt: z.string().exactOptional(),
  refs: z.array(nonBlank).exactOptional(),
  projectId: nonBlank.nullable().exactOptional(),
});
export type SaveAgentPresetBody = DeepReadonly<z.infer<typeof saveAgentPresetBodySchema>>;

export const crewSchema = z.object({
  id: nonBlank,
  name: nonBlank,
  description: z.string(),
  presetIds: z.array(nonBlank),
  projectId: nonBlank.nullable().exactOptional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Crew = DeepReadonly<z.infer<typeof crewSchema>>;

export const saveCrewBodySchema = z.object({
  // Omit id to create with a Host-generated ID; pass id only to update an existing crew (missing id rejects with NOT_FOUND).
  id: nonBlank.exactOptional(),
  name: nonBlank,
  description: z.string(),
  presetIds: z.array(nonBlank).min(1),
  projectId: nonBlank.nullable().exactOptional(),
});
export type SaveCrewBody = DeepReadonly<z.infer<typeof saveCrewBodySchema>>;

export const agentPresetSummarySchema = z.object({
  id: nonBlank,
  name: nonBlank,
  description: z.string(),
  projectId: nonBlank.nullable().exactOptional(),
  available: z.boolean(),
  unavailableReason: z.string().exactOptional(),
  repairPath: presetRepairPathSchema.exactOptional(),
});
export type AgentPresetSummary = DeepReadonly<z.infer<typeof agentPresetSummarySchema>>;

export const crewSummarySchema = z.object({
  id: nonBlank,
  name: nonBlank,
  description: z.string(),
  projectId: nonBlank.nullable().exactOptional(),
  presetCount: z.number().int().nonnegative(),
  invalidPresetIds: z.array(nonBlank).exactOptional(),
  repairPath: presetRepairPathSchema.exactOptional(),
});
export type CrewSummary = DeepReadonly<z.infer<typeof crewSummarySchema>>;

export const crewPresetMemberSchema = z.discriminatedUnion("status", [
  z.object({ presetId: nonBlank, status: z.literal("available"), preset: agentPresetSummarySchema }),
  z.object({ presetId: nonBlank, status: z.literal("missing"), repairPath: presetRepairPathSchema }),
]);
export type CrewPresetMember = DeepReadonly<z.infer<typeof crewPresetMemberSchema>>;

export const crewDetailSchema = crewSchema.extend({
  members: z.array(crewPresetMemberSchema),
  repairPath: presetRepairPathSchema.exactOptional(),
});
export type CrewDetail = DeepReadonly<z.infer<typeof crewDetailSchema>>;

export const presetCatalogQuerySchema = z.union([
  z.strictObject({ view: z.literal("catalog").exactOptional() }),
  z.strictObject({ view: z.literal("crew"), crewId: nonBlank }),
  z.strictObject({ view: z.literal("preset"), presetId: nonBlank }),
]);
export type PresetCatalogQuery = DeepReadonly<z.infer<typeof presetCatalogQuerySchema>>;

export const presetCatalogResponseSchema = z.union([
  z.object({
    view: z.literal("catalog"),
    presets: z.array(agentPresetSummarySchema),
    crews: z.array(crewSummarySchema),
  }),
  z.object({
    view: z.literal("crew"),
    status: z.literal("available"),
    crew: crewDetailSchema,
  }),
  z.object({
    view: z.literal("crew"),
    status: z.enum(["missing", "forbidden"]),
    crewId: nonBlank,
    repairPath: presetRepairPathSchema,
  }),
  z.object({
    view: z.literal("preset"),
    status: z.literal("available"),
    preset: agentPresetSchema,
  }),
  z.object({
    view: z.literal("preset"),
    status: z.enum(["missing", "forbidden"]),
    presetId: nonBlank,
    repairPath: presetRepairPathSchema,
  }),
]);
export type PresetCatalogResponse = DeepReadonly<z.infer<typeof presetCatalogResponseSchema>>;

export const presetCatalogSnapshotSchema = z.object({
  presets: z.array(agentPresetSchema),
  presetSummaries: z.array(agentPresetSummarySchema),
  crews: z.array(crewSummarySchema),
});
export type PresetCatalogSnapshot = DeepReadonly<z.infer<typeof presetCatalogSnapshotSchema>>;

export function executionTargetKey(target: ModelSelection): string {
  const options = target.options?.length
    ? [...target.options]
      .sort((a, b) => a.id.localeCompare(b.id) || String(a.value).localeCompare(String(b.value)))
      .map(option => `${option.id}=${String(option.value)}`)
      .join(",")
    : "";
  return options ? `${target.instanceId}/${target.model}?${options}` : `${target.instanceId}/${target.model}`;
}

export const executionMentionRefSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("preset"), presetId: nonBlank }),
  z.strictObject({
    kind: z.literal("crew"), crewId: nonBlank,
    // Retries may pin the originally resolved roster. The Host still resolves and authorizes the Crew.
    expectedPresetIds: z.array(nonBlank).exactOptional(),
  }),
  z.strictObject({ kind: z.literal("child_thread"), childThreadId: nonBlank }),
  z.strictObject({ kind: z.literal("target"), target: modelSelectionSchema }),
]);
export type ExecutionMentionRef = DeepReadonly<z.infer<typeof executionMentionRefSchema>>;
export const executionMentionsSchema = z.array(executionMentionRefSchema).max(64);

export const executionMentionMarkerEntrySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("preset"), presetId: nonBlank, label: z.string().exactOptional() }),
  z.strictObject({ kind: z.literal("crew"), crewId: nonBlank, label: z.string().exactOptional(), presetIds: z.array(nonBlank).exactOptional() }),
  z.strictObject({ kind: z.literal("child_thread"), childThreadId: nonBlank, label: z.string().exactOptional() }),
  z.strictObject({ kind: z.literal("target"), target: modelSelectionSchema, label: z.string().exactOptional() }),
]);
export type ExecutionMentionMarkerEntry = DeepReadonly<z.infer<typeof executionMentionMarkerEntrySchema>>;

const procedure = oc.errors({
  BAD_REQUEST: { data: errorEnvelopeSchema },
  FORBIDDEN: { data: errorEnvelopeSchema },
  NOT_FOUND: { data: errorEnvelopeSchema },
  CONFLICT: { data: errorEnvelopeSchema },
  INTERNAL_SERVER_ERROR: { data: errorEnvelopeSchema },
}).route({ inputStructure: "detailed" });

const scopeQuery = z.object({ projectId: nonBlank.exactOptional() }).exactOptional();
const presetParams = z.object({ presetId: nonBlank });
const crewParams = z.object({ crewId: nonBlank });

const configurationRequestSchema = z.strictObject({
  cwd: z.string(),
  projectId: nonBlank.nullable(),
  selection: modelSelectionSchema,
  message: nonBlank.max(12000),
  history: z.array(z.object({ request: z.string(), answer: z.string() })).max(12),
  draft: z.strictObject({
    name: z.string(), description: z.string(),
    prompt: z.string().exactOptional(),
    skills: z.array(presetSkillRefSchema).exactOptional(),
    selectedIds: z.array(nonBlank).exactOptional(),
  }),
  skills: z.array(nonBlank),
  references: z.array(z.strictObject({ kind: z.enum(["preset", "crew", "skill"]), id: nonBlank })).max(32),
});
export type ConfigurationRequest = DeepReadonly<z.infer<typeof configurationRequestSchema>>;

export const configurationReplySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("question"), note: nonBlank, choices: z.array(nonBlank).min(2).max(4) }),
  z.strictObject({
    kind: z.literal("preset"), note: z.string(), name: nonBlank.exactOptional(),
    description: nonBlank.exactOptional(), prompt: nonBlank.exactOptional(),
    addSkills: z.array(nonBlank).exactOptional(),
  }),
  z.strictObject({
    kind: z.literal("crew"), note: z.string(), name: nonBlank.exactOptional(),
    description: nonBlank.exactOptional(), addIds: z.array(nonBlank).exactOptional(),
    removeIds: z.array(nonBlank).exactOptional(), missingRole: nonBlank.exactOptional(),
  }),
]);

export const configurationEventSchema = z.union([
  z.strictObject({ kind: z.literal("preview"), text: z.string() }),
  z.strictObject({ kind: z.literal("failed"), message: nonBlank }),
  configurationReplySchema,
]);

export const presetsContract = {
  configure: procedure.route({ method: "POST", path: "/api/presets/configure" })
    .input(z.object({ body: configurationRequestSchema })).output(eventIterator(configurationEventSchema)),
  getCatalog: procedure.route({ method: "GET", path: "/api/presets/catalog" })
    .input(z.object({ query: scopeQuery })).output(presetCatalogSnapshotSchema),
  listPresets: procedure.route({ method: "GET", path: "/api/presets" })
    .input(z.object({ query: scopeQuery })).output(z.array(agentPresetSchema)),
  getPreset: procedure.route({ method: "GET", path: "/api/presets/{presetId}" })
    .input(z.object({ params: presetParams, query: scopeQuery })).output(agentPresetSchema),
  // Without id: Host creates a new preset; with id: updates only an existing preset (404 Preset:NotFound if missing).
  savePreset: procedure.route({ method: "PUT", path: "/api/presets" })
    .input(z.object({ body: saveAgentPresetBodySchema })).output(agentPresetSchema),
  deletePreset: procedure.route({ method: "DELETE", path: "/api/presets/{presetId}" })
    .input(z.object({ params: presetParams })).output(z.object({ presetId: nonBlank })),
  listCrews: procedure.route({ method: "GET", path: "/api/crews" })
    .input(z.object({ query: scopeQuery })).output(z.array(crewSchema)),
  getCrew: procedure.route({ method: "GET", path: "/api/crews/{crewId}" })
    .input(z.object({ params: crewParams, query: scopeQuery })).output(crewDetailSchema),
  // Without id: Host creates a new crew; with id: updates only an existing crew (404 Crew:NotFound if missing).
  saveCrew: procedure.route({ method: "PUT", path: "/api/crews" })
    .input(z.object({ body: saveCrewBodySchema })).output(crewSchema),
  deleteCrew: procedure.route({ method: "DELETE", path: "/api/crews/{crewId}" })
    .input(z.object({ params: crewParams })).output(z.object({ crewId: nonBlank })),
  discoverCatalog: procedure.route({ method: "POST", path: "/api/presets/discover" })
    .input(z.object({ query: scopeQuery, body: presetCatalogQuerySchema })).output(presetCatalogResponseSchema),
};
