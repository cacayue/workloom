import { createServer } from "node:http";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { loadServerSettings } from "./settings/server-settings.ts";

const routes = HttpRouter.add(
  "GET",
  "/healthz",
  Effect.succeed(HttpServerResponse.jsonUnsafe({ status: "ok" })),
);

const host = HttpRouter.serve(routes).pipe(
  Layer.provide(NodeHttpServer.layer(createServer, {
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 3775),
  })),
);

await loadServerSettings();

NodeRuntime.runMain(Layer.launch(host));