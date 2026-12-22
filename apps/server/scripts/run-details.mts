import { runDetailsPageSchema } from "@workloom/contracts";
import { runDetailsCli } from "./run-details-cli.mts";

await runDetailsCli("node apps/server/scripts/run-details.mts", async query => {
  const port = Number(process.env.PORT ?? 3775);
  const response = await fetch(`http://127.0.0.1:${port}/api/run-details/query`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(query),
    redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (response.status === 400) return { error: 2 };
  if ([401, 403, 404].includes(response.status)) return { error: 3 };
  if (!response.ok) return { error: 4 };
  return { page: runDetailsPageSchema.parse(await response.json()) };
});
