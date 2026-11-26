import { z } from "zod";
import type { HealthStatusResponse } from "@workloom/contracts";

export const healthStatusResponseSchema = z.object({ status: z.string() }) satisfies z.ZodType<HealthStatusResponse>;
