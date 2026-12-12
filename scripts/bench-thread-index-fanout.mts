// The measurement runs inside the server workspace, using its real SQLite and Effect dependencies.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

execFileSync(process.execPath, [fileURLToPath(new URL("../apps/server/scripts/bench-thread-index-fanout.mts", import.meta.url))], { stdio: "inherit" });
