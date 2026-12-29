import { NodeRuntime } from "@effect/platform-node";
import { Cause, Effect, Exit, Runtime } from "effect";
import { join } from "node:path";
import { homedir } from "node:os";
import { isMainThread } from "node:worker_threads";
import { existsSync } from "node:fs";
import { createHostProgram } from "./host-program.ts";
import { HostOccupied } from "./process/provider-process-registry.ts";
import { hostResources, runtimePaths } from "./shared/runtime-paths.ts";
import { serveDesktopRunDetails } from "./transport/run-details/server.ts";

function desktopHost() {
  if (!process.send) throw new Error("Desktop Host requires a private IPC channel");
  for (const key of Object.keys(process.env)) if (key.startsWith("ELECTRON_")) delete process.env[key];
  process.once("disconnect", () => process.kill(process.pid, "SIGTERM"));
  return Effect.gen(function* () {
    const session = yield* Effect.promise(() => new Promise<string>((resolve, reject) => {
      process.once("message", (value: unknown) => {
        if (typeof value === "string" && /^[a-f0-9]{64}$/.test(value)) resolve(value);
        else reject(new Error("Invalid desktop handshake"));
      });
    }));
    const paths = runtimePaths();
    const measurements = process.argv[3] === "--a2-measurements" && paths.baseDir === join(homedir(), ".workloom-a2-455") &&
      process.env.WORKLOOM_STATE_DIR === undefined && process.env.WORKLOOM_SETTINGS_PATH === undefined
      ? join(paths.baseDir, "measurements") : undefined;
    const { port, instance, buildId, queryRunDetails } = yield* createHostProgram(paths, 0, undefined, session, measurements).pipe(
      Effect.tapCause(cause => Effect.sync(() => {
        if (Cause.squash(cause) instanceof HostOccupied) process.send!({ pid: process.pid, error: "HOST_BUSY" });
      })),
    );
    // Only the deb ships this client. Never publish the Desktop IPC credential.
    if (process.platform === "linux" && buildId && existsSync(new URL("bin/run-details.js", hostResources))) {
      yield* serveDesktopRunDetails(paths.stateDir, instance, buildId, queryRunDetails);
    }
    process.send!({ pid: process.pid, port, instance, buildId });
  });
}

// The packaged measurement worker loads this same bundle. Only the main thread owns the Host.
if (isMainThread) {
  const program = process.argv[2] === "--desktop-host" ? desktopHost() : createHostProgram();
  NodeRuntime.runMain(Effect.scoped(program.pipe(Effect.andThen(Effect.never))), {
    teardown: (exit, onExit) => {
      if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) onExit(0);
      else Runtime.defaultTeardown(exit, onExit);
    },
  });
}
