import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import { providerOptionSelectionsSchema } from "../provider/model.ts";
import { RUNTIME_MODES } from "../provider/provider-policy.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { presetRepairPathSchema, presetRuntimeModeSchema, presetSkillRefSchema } from "./execution-presets.ts";

const timestamp = z.iso.datetime({ offset: true });
const nonBlank = z.string().regex(/\S/);

export const TARGET_RESOLUTION_ISSUE_CODES = [
  "driver_not_registered",
  "mcp_unavailable",
  "model_unavailable",
  "option_unavailable",
  "scope_not_enforceable",
  "skill_missing",
  "skill_unreadable",
  "ref_unreadable",
  "preset_missing",
  "preset_forbidden",
  "invalid_cwd",
] as const;
export type TargetResolutionIssueCode = (typeof TARGET_RESOLUTION_ISSUE_CODES)[number];

export const targetResolutionOverrideSchema = z.object({
  selection: z.object({
    instanceId: nonBlank.exactOptional(),
    model: nonBlank.exactOptional(),
    options: providerOptionSelectionsSchema.exactOptional(),
  }).exactOptional(),
  runtimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  interactionMode: z.enum(["default", "plan"]).exactOptional(),
  skills: z.array(presetSkillRefSchema).exactOptional(),
  refs: z.array(nonBlank).exactOptional(),
});
export type TargetResolutionOverride = DeepReadonly<z.infer<typeof targetResolutionOverrideSchema>>;

export const presetSourceVersionSchema = z.object({
  runtimeMode: presetRuntimeModeSchema.exactOptional(),
  presetId: nonBlank,
  presetName: nonBlank,
  presetUpdatedAt: timestamp,
});
export type PresetSourceVersion = DeepReadonly<z.infer<typeof presetSourceVersionSchema>>;

export const targetResolutionPresetSnapshotSchema = z.object({
  runtimeMode: presetRuntimeModeSchema.exactOptional(),
  id: nonBlank,
  name: nonBlank,
  updatedAt: timestamp,
  selection: modelSelectionSchema,
  skills: z.array(presetSkillRefSchema).exactOptional(),
  refs: z.array(nonBlank).exactOptional(),
  prompt: z.string().exactOptional(),
});
export type TargetResolutionPresetSnapshot = DeepReadonly<z.infer<typeof targetResolutionPresetSnapshotSchema>>;

export const targetResolutionInputSchema = z.object({
  explicit: targetResolutionOverrideSchema.exactOptional(),
  presetId: nonBlank.exactOptional(),
  preset: targetResolutionPresetSnapshotSchema.exactOptional(),
  inherited: z.object({
    selection: modelSelectionSchema,
    runtimeMode: z.enum(RUNTIME_MODES),
    interactionMode: z.enum(["default", "plan"]),
    maxRuntimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  }),
  targetCwd: z.string(),
  callerKind: z.enum(["user_mention", "autonomous"]),
});
export type TargetResolutionInput = DeepReadonly<z.infer<typeof targetResolutionInputSchema>>;

export const skillVerificationSchema = z.object({
  name: nonBlank,
  source: z.enum(["explicit", "preset", "prompt"]),
  status: z.enum(["available", "missing", "unreadable"]),
  scope: z.string().exactOptional(),
  path: z.string().exactOptional(),
  cwd: z.string(),
  reason: z.string().exactOptional(),
});
export type SkillVerification = DeepReadonly<z.infer<typeof skillVerificationSchema>>;

export const refVerificationSchema = z.object({
  ref: nonBlank,
  source: z.enum(["explicit", "preset"]),
  status: z.enum(["readable", "unreadable"]),
  cwd: z.string(),
  reason: z.string().exactOptional(),
});
export type RefVerification = DeepReadonly<z.infer<typeof refVerificationSchema>>;

export const targetResolutionIssueSchema = z.object({
  code: z.enum(TARGET_RESOLUTION_ISSUE_CODES),
  item: z.string(),
  cwd: z.string(),
  message: z.string(),
  repairAction: z.string(),
  repairPath: presetRepairPathSchema.exactOptional(),
});
export type TargetResolutionIssue = DeepReadonly<z.infer<typeof targetResolutionIssueSchema>>;

export const targetResolutionResultSchema = z.object({
  status: z.enum(["ready", "blocked"]),
  cwd: z.string(),
  resolvedSelection: modelSelectionSchema.exactOptional(),
  resolvedPolicy: z.object({
    cwd: z.string(),
    runtimeMode: z.enum(RUNTIME_MODES),
    interactionMode: z.enum(["default", "plan"]),
    maxRuntimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  }).exactOptional(),
  presetSource: presetSourceVersionSchema.exactOptional(),
  skills: z.array(skillVerificationSchema),
  refs: z.array(refVerificationSchema),
  issues: z.array(targetResolutionIssueSchema),
  // True only for autonomous caller choices before admission; user-mentioned targets wait for user repair.
  canAgentReselect: z.boolean(),
});
export type TargetResolutionResult = DeepReadonly<z.infer<typeof targetResolutionResultSchema>>;

export const skillAdoptionEntrySchema = z.object({
  name: nonBlank,
  selected: z.boolean(),
  source: z.enum(["explicit", "preset", "prompt", "native"]).exactOptional(),
  status: z.enum(["adopted", "unknown"]),
});
export type SkillAdoptionEntry = DeepReadonly<z.infer<typeof skillAdoptionEntrySchema>>;

export const executionAdoptionRecordSchema = z.object({
  requestedTarget: modelSelectionSchema,
  actualTarget: modelSelectionSchema.nullable(),
  requestedRuntimeMode: z.enum(RUNTIME_MODES),
  actualRuntimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  presetSource: presetSourceVersionSchema.exactOptional(),
  skills: z.array(skillAdoptionEntrySchema),
  refs: z.array(nonBlank).exactOptional(),
  cwd: z.string(),
  reselectionReason: z.string().exactOptional(),
});
export type ExecutionAdoptionRecord = DeepReadonly<z.infer<typeof executionAdoptionRecordSchema>>;
