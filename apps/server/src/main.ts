import { NodeRuntime } from "@effect/platform-node";
import { Cause, Effect, Exit, Runtime } from "effect";
import { createHostProgram } from "./host-program.ts";
import { HostOccupied } from "./process/provider-process-registry.ts";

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
    const { port, instance, buildId } = yield* createHostProgram(undefined, 0, undefined, session).pipe(
      Effect.tapCause(cause => Effect.sync(() => {
        if (Cause.squash(cause) instanceof HostOccupied) process.send!({ pid: process.pid, error: "HOST_BUSY" });
      })),
    );
    process.send!({ pid: process.pid, port, instance, buildId });
  });
}

const program = process.argv[2] === "--desktop-host" ? desktopHost() : createHostProgram();
NodeRuntime.runMain(Effect.scoped(program.pipe(Effect.andThen(Effect.never))), {
  teardown: (exit, onExit) => {
    if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) onExit(0);
    else Runtime.defaultTeardown(exit, onExit);
  },
});
