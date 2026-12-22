import { readFileSync } from "node:fs";
import { hostResources } from "../src/shared/runtime-paths.ts";
import { queryDesktopRunDetails } from "../src/transport/run-details/client.ts";
import { runDetailsCli } from "./run-details-cli.mts";

await runDetailsCli("workloom-run-details", query => {
  const buildId = readFileSync(new URL("build-id", hostResources), "utf8").trim();
  return queryDesktopRunDetails(query, buildId);
});
