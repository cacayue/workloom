import { sql } from "drizzle-orm";
import { threadInputs } from "./schema.ts";

export const visibleInput = sql`not exists (select 1 from runs r where r.thread_id = ${threadInputs.threadId}
  and r.rewound_at is not null and (r.input_id = ${threadInputs.id} or r.id = ${threadInputs.targetRunId}))`;
