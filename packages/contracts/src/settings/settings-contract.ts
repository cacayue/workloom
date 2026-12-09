import { oc } from "@orpc/contract";
import { z } from "zod";
import { serverSettingsSchema } from "./server-settings.ts";

const result = z.object({
  settings: serverSettingsSchema,
  meta: z.object({ settingsPath: z.string(), schemaVersion: z.literal(1), envLocks: z.record(z.string(), z.string()) }),
  diagnostics: z.array(z.object({ field: z.string(), message: z.string() })),
  storage: z.array(z.object({ id: z.enum(["settings","stateDb","attachments","scratch","worktrees"]), path: z.string(), bytes: z.number().nullable() })),
});
const patch = serverSettingsSchema.omit({ schemaVersion: true, textGenerators: true, secretProviders: true }).partial().extend({ workbench: serverSettingsSchema.shape.workbench.partial().strict().exactOptional() }).strict();
const api = oc.route({ inputStructure: "detailed" });
export const settingsContract = {
  get: api.route({ method: "GET", path: "/api/settings" }).output(result),
  update: api.route({ method: "PATCH", path: "/api/settings" }).input(z.object({ body: patch })).output(result),
  reload: api.route({ method: "POST", path: "/api/settings/reload" }).output(result),
  overwriteDefaults: api.route({ method: "POST", path: "/api/settings/overwrite-defaults" }).input(z.object({ body: z.object({ confirm: z.literal(true) }) })).output(result),
  resetWorkbench: api.route({ method: "POST", path: "/api/settings/reset-workbench" }).output(result),
};
export type SettingsPatch = z.infer<typeof patch>;
export type SettingsSnapshot = z.infer<typeof result>;
