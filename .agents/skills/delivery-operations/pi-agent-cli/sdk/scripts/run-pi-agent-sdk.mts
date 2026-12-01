#!/usr/bin/env node
import { readFile } from "node:fs/promises";

import { runPiAgentSdk } from "../runtime/sdk-runner-core.mts";
import { sanitize } from "../runtime/event-sink.mts";
import { validateConfig } from "../runtime/pi-session-adapter.mts";

async function readConfig() {
  const [configPath] = process.argv.slice(2);
  if (!configPath || process.argv.length !== 3) {
    throw new Error("Expected exactly one JSON config file path");
  }
  try {
    return JSON.parse(await readFile(configPath, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Config file contains invalid JSON");
    }
    throw error;
  }
}

try {
  const config = validateConfig(await readConfig());
  const result = await runPiAgentSdk(config);
  process.stdout.write(`${JSON.stringify(sanitize(result))}\n`);
  process.exitCode = result.status === "FAILED_CLOSED" ? 2 : 0;
} catch (error) {
  const message = sanitize(error instanceof Error ? error.message : "Pi SDK runner failed");
  process.stdout.write(`${JSON.stringify({ status: "FAILED_CLOSED", message })}\n`);
  process.exitCode = 2;
}
