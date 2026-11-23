import { createServer } from "node:http";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { loadServerSettings } from "./settings/server-settings.ts";
import { ProviderDriverRegistry } from "./providers/driver-registry.ts";
import { createProviderHost } from "./providers/provider-host.ts";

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

const settings = await loadServerSettings();
const providerHost = createProviderHost(settings);

const providerDrivers = new ProviderDriverRegistry(providerHost);

const missingDriverCount = Object.values(settings.providerInstances).filter(
  (instance) => instance.enabled !== false && providerDrivers.get(instance.driver) === undefined,
).length;

if (missingDriverCount > 0) {
  console.warn(`Provider drivers unavailable for ${missingDriverCount} enabled instance(s).`);
}

NodeRuntime.runMain(Layer.launch(host));