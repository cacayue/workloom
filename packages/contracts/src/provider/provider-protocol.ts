import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { serverProviderSchema } from "./server-provider.ts";

export const providersListResponseSchema = z.object({ providers: z.array(serverProviderSchema) });

export type ProvidersListResponse = DeepReadonly<z.infer<typeof providersListResponseSchema>>;
