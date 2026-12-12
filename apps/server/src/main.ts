import { NodeRuntime } from "@effect/platform-node";
import { Cause, Effect, Exit, Runtime } from "effect";
import { createHostProgram } from "./host-program.ts";

NodeRuntime.runMain(Effect.scoped(createHostProgram().pipe(Effect.andThen(Effect.never))), {
  teardown: (exit, onExit) => {
    if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) onExit(0);
    else Runtime.defaultTeardown(exit, onExit);
  },
});
