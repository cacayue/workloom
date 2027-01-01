import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

// A structured key deliberately fails validation on a Host that only accepts legacy strings.
export const recoveryCommandKeySchema = z.strictObject({ epoch: z.uuid(), id: z.uuid() });
export type RecoveryCommandKey = DeepReadonly<z.infer<typeof recoveryCommandKeySchema>>;
