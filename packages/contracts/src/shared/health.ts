import { oc, type ContractProcedure, type Schema } from "@orpc/contract";
import { z } from "zod";
import type { DeepReadonly } from "./primitives.ts";

const healthStatusResponseSchema = z.object({
  status: z.string(),
  recoveryCommandEpoch: z.uuid().exactOptional(),
});

type HealthStatusResponse = DeepReadonly<z.infer<typeof healthStatusResponseSchema>>;

export const healthContract: ContractProcedure<
  Schema<unknown, unknown>,
  z.ZodType<HealthStatusResponse, HealthStatusResponse>,
  Record<never, never>,
  Record<never, never>
> = oc.route({ method: "GET", path: "/healthz" }).output(healthStatusResponseSchema);
