import { oc, type ContractProcedure, type Schema } from "@orpc/contract";
import { RUNTIME_MODES } from "./provider-policy.ts";
import { modelSelectionSchema } from "./model-selection.ts";
import { workspaceSnapshotSchema } from "./server-provider.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { z } from "zod";
import { providersListResponseSchema, type ProvidersListResponse } from "./provider-protocol.ts";

type ProvidersProcedure = ContractProcedure<
  Schema<unknown, unknown>,
  z.ZodType<ProvidersListResponse, ProvidersListResponse>,
  Record<never, never>,
  Record<never, never>
>;

const target = z.object({ instanceId: z.string().min(1), cwd: z.string() });
const execution = z.object({
  selection: modelSelectionSchema,
  policy: z.object({ runtimeMode: z.enum(RUNTIME_MODES), interactionMode: z.enum(["default", "plan"]).exactOptional() }),
});
export type WorkspaceExecutionCheck = DeepReadonly<z.infer<typeof execution>>;

const workspace = z.object({ body: target.extend({
  execution: execution.exactOptional(),
  includeSkills: z.boolean().exactOptional(),
  files: z.array(z.string()).max(256).exactOptional(),
  references: z.array(z.string()).max(256).exactOptional(),
}) });
const snapshot = workspaceSnapshotSchema.extend({
  instanceId: z.string(), invalidFiles: z.array(z.string()), invalidReferences: z.array(z.string()),
  // Absent on legacy requests and responses: never evidence of a passed execution check.
  executionChecked: z.literal(true).exactOptional(),
  skillCatalogStatus: z.enum(["available", "unavailable", "not_requested"]).exactOptional(),
});
const command = z.object({ body: target.extend({ name: z.string().min(1) }) });
const refreshInstance = z.object({ body: z.object({ instanceId: z.string().min(1), model: z.string().min(1).exactOptional() }) });
const auth = z.object({body:z.object({
  instanceId:z.string().min(1), owner:z.uuid(), flow:z.uuid(),
  action:z.enum(["url","code","status","submit","cancel"]), response:z.string().max(16384).exactOptional(),
})});
const state = z.object({status:z.enum(["starting","waiting","checking","authenticated","failed","cancelled"]),url:z.url().exactOptional()});
export type ProviderLogin = z.infer<typeof auth>["body"];
export type ProviderLoginState = z.infer<typeof state>;
const receipt = target.extend({ name: z.string(), completedAt: z.iso.datetime(), result: z.string().min(1) });
type Procedure<I, O> = ContractProcedure<z.ZodType<I, I>, z.ZodType<DeepReadonly<O>, DeepReadonly<O>>, Record<never, never>, Record<never, never>>;

export const providersContract: {
  readonly auth: Procedure<z.infer<typeof auth>, ProviderLoginState>;
  readonly list: ProvidersProcedure;
  readonly refresh: ProvidersProcedure;
  readonly refreshInstance: Procedure<z.infer<typeof refreshInstance>, ProvidersListResponse>;
  readonly workspace: Procedure<z.infer<typeof workspace>, z.infer<typeof snapshot>>;
  readonly command: Procedure<z.infer<typeof command>, z.infer<typeof receipt>>;
} = {
  auth: oc.route({method:"POST",inputStructure:"detailed",path:"/api/providers/auth"}).input(auth).output(state),
  workspace: oc.route({ method: "POST", inputStructure: "detailed", path: "/api/providers/workspace" }).input(workspace).output(snapshot),
  command: oc.route({ method: "POST", inputStructure: "detailed", path: "/api/providers/command" }).input(command).output(receipt),
  list: oc.route({ method: "GET", path: "/api/providers" }).output(providersListResponseSchema),
  refresh: oc.route({ method: "POST", path: "/api/providers/refresh" }).output(providersListResponseSchema),
  refreshInstance: oc.route({ method: "POST", inputStructure: "detailed", path: "/api/providers/refresh-instance" }).input(refreshInstance).output(providersListResponseSchema),
};
