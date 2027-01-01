import { randomUUID } from "node:crypto";
import type { AgentPreset, Crew, PresetSourceVersion, SaveAgentPresetBody, SaveCrewBody } from "@workloom/contracts";
import { asc, eq, inArray, isNull, or } from "drizzle-orm";
import type { ExecutionPresetsStore, Mutable } from "../../shared/ports/execution-presets.ts";
import { type SqliteDb, withWriteTx } from "../sqlite.ts";
import { agentPresets, crews } from "./schema.ts";

const presetFields = {
  id: agentPresets.id,
  runtimeMode: agentPresets.runtimeMode,
  runtimeModeReselectionRequired: agentPresets.runtimeModeReselectionRequired,
  name: agentPresets.name,
  description: agentPresets.description,
  instanceId: agentPresets.instanceId,
  model: agentPresets.model,
  optionsJson: agentPresets.optionsJson,
  skillsJson: agentPresets.skillsJson,
  prompt: agentPresets.prompt,
  refsJson: agentPresets.refsJson,
  projectId: agentPresets.projectId,
  createdAt: agentPresets.createdAt,
  updatedAt: agentPresets.updatedAt,
};

function toAgentPreset(row: Pick<typeof agentPresets.$inferSelect, keyof typeof presetFields>): Mutable<AgentPreset> {
  return {
    id: row.id,
    ...(row.runtimeMode !== null && { runtimeMode: row.runtimeMode }),
    ...(row.runtimeModeReselectionRequired && { runtimeModeReselectionRequired: true as const }),
    name: row.name,
    description: row.description,
    selection: {
      instanceId: row.instanceId,
      model: row.model,
      ...(row.optionsJson?.length && {
        options: row.optionsJson.map(option => ({ id: option.id, value: option.value })),
      }),
    },
    ...(row.skillsJson != null && {
      skills: row.skillsJson.map(skill => ({
        name: skill.name,
        ...(skill.scope !== undefined && { scope: skill.scope }),
        ...(skill.path !== undefined && { path: skill.path }),
      })),
    }),
    ...(row.prompt !== null && { prompt: row.prompt }),
    ...(row.refsJson != null && { refs: [...row.refsJson] }),
    ...(row.projectId !== null && { projectId: row.projectId }),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toCrew(row: typeof crews.$inferSelect): Mutable<Crew> {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    presetIds: [...row.presetIdsJson],
    ...(row.projectId !== null && { projectId: row.projectId }),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function dedupePresetIds(presetIds: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of presetIds) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function scopeWhere(column: typeof agentPresets.projectId | typeof crews.projectId, scopeProjectId?: string | null) {
  return scopeProjectId ? or(isNull(column), eq(column, scopeProjectId)) : isNull(column);
}

function isVisibleInScope(recordProjectId: string | null | undefined, scopeProjectId?: string | null): boolean {
  return recordProjectId == null || (scopeProjectId != null && recordProjectId === scopeProjectId);
}

export function isCurrentPresetVersion(db: SqliteDb, snapshot: PresetSourceVersion): boolean {
  const row = db.select(presetFields).from(agentPresets).where(eq(agentPresets.id, snapshot.presetId)).get();
  return !!row && !row.runtimeModeReselectionRequired && row.updatedAt === snapshot.presetUpdatedAt &&
    (row.runtimeMode ?? undefined) === snapshot.runtimeMode;
}

export function createExecutionPresetsStore(db: SqliteDb): ExecutionPresetsStore {
  return {
    listVisiblePresets: (scopeProjectId) =>
      db.select(presetFields)
        .from(agentPresets)
        .where(scopeWhere(agentPresets.projectId, scopeProjectId))
        .orderBy(asc(agentPresets.name), asc(agentPresets.id))
        .all()
        .map(toAgentPreset),

    getPresetById: (presetId) => {
      const row = db.select(presetFields).from(agentPresets).where(eq(agentPresets.id, presetId)).get();
      return row ? toAgentPreset(row) : null;
    },

    getPresetsByIds: (presetIds) => {
      const unique = dedupePresetIds(presetIds);
      const map = new Map<string, Mutable<AgentPreset>>();
      if (!unique.length) return map;
      for (const row of db.select(presetFields).from(agentPresets).where(inArray(agentPresets.id, unique)).all()) {
        map.set(row.id, toAgentPreset(row));
      }
      return map;
    },

    savePreset: (body: SaveAgentPresetBody, at, confirmedRuntimeMode) => withWriteTx(db, tx => {
      const values = {
        ...(body.runtimeMode !== undefined && { runtimeMode: body.runtimeMode }),
        name: body.name,
        description: body.description,
        instanceId: body.selection.instanceId,
        model: body.selection.model,
        optionsJson: body.selection.options?.length
          ? body.selection.options.map(option => ({ id: option.id, value: option.value }))
          : null,
        skillsJson: body.skills
          ? body.skills.map(skill => ({
            name: skill.name,
            ...(skill.scope !== undefined && { scope: skill.scope }),
            ...(skill.path !== undefined && { path: skill.path }),
          }))
          : null,
        prompt: body.prompt ?? null,
        refsJson: body.refs ? [...body.refs] : null,
        projectId: body.projectId ?? null,
        updatedAt: at,
      };
      if (body.id === undefined) {
        const row = tx.insert(agentPresets).values({ id: randomUUID(), ...values, createdAt: at }).returning(presetFields).get()!;
        return toAgentPreset(row);
      }
      const row = tx.update(agentPresets).set({ ...values,
        ...(confirmedRuntimeMode && { runtimeModeReselectionRequired: false }),
      }).where(eq(agentPresets.id, body.id)).returning(presetFields).get();
      return row ? toAgentPreset(row) : null;
    }),

    deletePreset: (presetId) => withWriteTx(db, tx =>
      tx.delete(agentPresets).where(eq(agentPresets.id, presetId)).run().changes > 0),

    listVisibleCrews: (scopeProjectId) =>
      db.select()
        .from(crews)
        .where(scopeWhere(crews.projectId, scopeProjectId))
        .orderBy(asc(crews.name), asc(crews.id))
        .all()
        .map(toCrew),

    getCrewById: (crewId) => {
      const row = db.select().from(crews).where(eq(crews.id, crewId)).get();
      return row ? toCrew(row) : null;
    },

    saveCrew: (body: SaveCrewBody, at) => withWriteTx(db, tx => {
      const existing = body.id !== undefined
        ? tx.select().from(crews).where(eq(crews.id, body.id)).get()
        : undefined;
      if (body.id !== undefined && !existing) {
        return { status: "crew_not_found" } as const;
      }

      const uniquePresetIds = dedupePresetIds(body.presetIds);
      const existingPresetIds = new Set(existing?.presetIdsJson ?? []);
      const presetsById = new Map<string, Pick<typeof agentPresets.$inferSelect, "id" | "projectId">>();
      if (uniquePresetIds.length) {
        for (const row of tx.select({ id: agentPresets.id, projectId: agentPresets.projectId }).from(agentPresets).where(inArray(agentPresets.id, uniquePresetIds)).all()) {
          presetsById.set(row.id, row);
        }
      }
      for (const presetId of uniquePresetIds) {
        const preset = presetsById.get(presetId);
        if (preset && !isVisibleInScope(preset.projectId, body.projectId)) {
          return { status: "forbidden_preset_scope" } as const;
        }
        if (!preset && !existingPresetIds.has(presetId)) {
          return { status: "preset_not_found", presetId } as const;
        }
      }

      const values = {
        name: body.name,
        description: body.description,
        presetIdsJson: uniquePresetIds,
        projectId: body.projectId ?? null,
        updatedAt: at,
      };
      if (body.id === undefined) {
        const row = tx.insert(crews).values({ id: randomUUID(), ...values, createdAt: at }).returning().get()!;
        return { status: "saved", crew: toCrew(row) } as const;
      }
      const row = tx.update(crews).set(values).where(eq(crews.id, body.id)).returning().get();
      return row ? ({ status: "saved", crew: toCrew(row) } as const) : ({ status: "crew_not_found" } as const);
    }),

    deleteCrew: (crewId) => withWriteTx(db, tx =>
      tx.delete(crews).where(eq(crews.id, crewId)).run().changes > 0),
  };
}
