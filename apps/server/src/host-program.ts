import type { SelectMount } from "./shared/ports/session-mount.ts";
import { MCP_PATH, McpSessionRegistry } from "./mcp/mcp-session-registry.ts";
import { createOrchestrationHandler } from "./mcp/orchestration-handlers.ts";
import { createMcpServer } from "./mcp/orchestration-mcp-server.ts";
import { createRunQuery, type Authorize } from "./persistence/runtime/run-query.ts";
import { createHostMeasurement, type HostMeasurement } from "./persistence/host-measurement.ts";
import type { ProviderDriver } from "@workloom/provider-core";
import { LOCAL_COMMAND_SCOPE, type ThreadId } from "@workloom/contracts";
import { runtimePaths } from "./shared/runtime-paths.ts";
import { NodeServices } from "@effect/platform-node";
import { defaultProviderInstances } from "./shared/provider-instances.ts";
import { Context, Deferred, Effect, Layer, Stream } from "effect";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { ownHostState, prepareProviderSpawner } from "./process/provider-process-registry.ts";
import { createThreadEventSource } from "./persistence/runtime/thread-event-source.ts";
import { createThreadCursor } from "./persistence/runtime/conversation-store.ts";
import { createThreadReadStore } from "./persistence/runtime/thread-read-store.ts";
import { ThreadEventBus } from "./runtime/thread-event-bus.ts";
import { HostStateDb, makeHostStateDbLayer } from "./persistence/host-state-db.ts";
import { sqliteRuntimeStoresLayer } from "./persistence/runtime/sqlite-runtime-stores.ts";
import { createCodexDriver } from "./providers/codex/codex-driver.ts";
import { piDriver } from "./providers/pi/driver.ts";
import { antigravityDriver } from "./providers/antigravity/driver.ts";
import { ProviderDriverRegistry } from "./providers/driver-registry.ts";
import { createProviderHost } from "./providers/provider-host.ts";
import { makeProviderRegistryLayer } from "./providers/provider-registry.ts";
import { resolveScratchDirectory } from "./runtime/scratch-directory.ts";
import { makeRuntimeHostLayer, RuntimeHost } from "./runtime/runtime-host.ts";
import { RuntimeStores } from "./shared/ports/runtime-stores.ts";
import { queryDiagnostics } from "./diagnostics/query.ts";
import type { DiagnosticQuery } from "./mcp/orchestration-handlers.ts";
import { bindAgentRead } from "./runtime/agent-run-details.ts";
import type { ReadAsAgent, QueryRunDetails } from "./shared/ports/run-details.ts";
import { SettingsService, makeSettingsLayer } from "./settings/settings-service.ts";
import { createHttpTransportServer } from "./transport/http/http-server.ts";

function makeHttpTransport(drivers: ProviderDriverRegistry, port: number, session: string | undefined,
  queryRunDetails: QueryRunDetails, mcp: ReturnType<typeof createMcpServer>, measurement?: HostMeasurement, diagnosticsStateDir?: string) {
  return Effect.gen(function* () {
    const db = yield* HostStateDb;
    const bus = yield* Effect.acquireRelease(Effect.sync(() => new ThreadEventBus(createThreadEventSource(db))), bus => Effect.sync(() => bus.close()));
    return yield* createHttpTransportServer({
      queryRunDetails, mcp, measurement, diagnosticsStateDir, drivers, bus, reads: createThreadReadStore(db),
      port, session, host: "127.0.0.1", threadCursor: createThreadCursor(db),
    });
  });
}

export const createHostProgram = (
  paths = runtimePaths(),
  port = Number(process.env.PORT ?? 3775),
  drivers?: ProviderDriver<unknown> | readonly ProviderDriver<unknown>[],
  session?: string,
  isolatedMeasurementDirectory?: string,
  authorizeObject?: Authorize,
) =>
  Effect.gen(function* () {
    const measurement = isolatedMeasurementDirectory
      ? yield* Effect.acquireRelease(Effect.sync(() => createHostMeasurement(isolatedMeasurementDirectory)),
        observer => Effect.sync(observer.stop))
      : undefined;
    const ready = measurement?.start({ source: "host", stage: "startup" });
    yield* ownHostState(paths.stateDir);
    const node = yield* Layer.build(NodeServices.layer);
    const base = yield* ChildProcessSpawner.ChildProcessSpawner.pipe(Effect.provide(node));
    const { spawner, blockedWorkspaces, processMonitor } = yield* Effect.acquireRelease(
      Effect.promise(() => prepareProviderSpawner(paths.stateDir, base)),
      registration => Effect.sync(registration.release),
    );
    const settingsLayer = yield* Layer.build(makeSettingsLayer(paths));
    return yield* Effect.gen(function* () {
      const service = yield* SettingsService;
      const settings = service.snapshot();
      const providerHost = createProviderHost(service.snapshot, service.changes.pipe(Stream.map(state => state.settings)), paths);
      const providerDrivers = new ProviderDriverRegistry(providerHost);
      const diagnosticsStateDir = process.env.WORKLOOM_SESSION_DIAGNOSTICS !== "0" ? paths.stateDir : undefined;
      const sessions = new McpSessionRegistry(diagnosticsStateDir !== undefined);
      const registered: readonly ProviderDriver<unknown>[] = drivers === undefined
        ? [createCodexDriver({ spawner }) as ProviderDriver<unknown>, piDriver(spawner, mount => sessions.resolveTools(mount)), antigravityDriver(spawner)]
        : Array.isArray(drivers) ? drivers : [drivers];
      for (const entry of registered) providerDrivers.register(entry);

      const providerLayer = makeProviderRegistryLayer({
        providerDrivers,
        preferredDefaultDrivers: providerDrivers.listDrivers().map(info => info.driverKind),
        settings: service.snapshot,
        providersBlocked: service.providersBlocked,
        instanceEntries: defaultProviderInstances(providerDrivers.listDrivers()),
        cwd: providerHost.paths.cwd,
        defaultModelSelection: settings.defaultModelSelection,
      });
      // Classify the old DB before advancing the instance identity checkpoint.
      const stateDbContext = yield* Layer.build(makeHostStateDbLayer(paths.dbPath, undefined, measurement, paths.baseDir,
        service.migrationDrivers(providerDrivers.listDrivers())));
      yield* Effect.promise(() => service.initializeProviders(providerDrivers));
      const stateDbLayer = Layer.succeed(HostStateDb, Context.get(stateDbContext, HostStateDb));
      const authorize = (scope: string, threadId: ThreadId) => {
        if (scope !== LOCAL_COMMAND_SCOPE) throw new Error("非法本地主体");
        return authorizeObject?.(scope, threadId);
      };
      if (authorizeObject?.isCurrent) authorize.isCurrent = authorizeObject.isCurrent.bind(authorizeObject);
      const mountSelector = yield* Deferred.make<SelectMount>();
      const runtimeHostLayer = makeRuntimeHostLayer(authorize, (mode, expected) => resolveScratchDirectory(providerHost.paths.stateDir, mode, expected), settings.continueThreadsAfterRestart, service.snapshot, blockedWorkspaces,
        kind => providerDrivers.get(kind)?.metadata.displayName ?? kind, paths, processMonitor, measurement, Deferred.await(mountSelector)).pipe(Layer.provideMerge(sqliteRuntimeStoresLayer));

      const context = yield* Layer.build(runtimeHostLayer.pipe(Layer.provideMerge(providerLayer), Layer.provideMerge(stateDbLayer)));
      const db = yield* HostStateDb.pipe(Effect.provide(context));
      const host = yield* RuntimeHost.pipe(Effect.provide(context));
      const stopRevocations = authorizeObject?.subscribeRevocations?.(host.invalidateReads);
      if (stopRevocations) yield* Effect.addFinalizer(() => Effect.sync(stopRevocations));
      const queryFacts = createRunQuery(db.$client, authorize, isolatedMeasurementDirectory, host.pendingRequestKinds);
      const { authorizeAgent, delegations, board } = yield* RuntimeStores.pipe(Effect.provide(context));
      const queryRunDetails: QueryRunDetails = ({ by, id }, cursor, limit) =>
        queryFacts({ kind: "local" }, { by, id, ...(cursor !== undefined && { cursor }), ...(limit !== undefined && { limit }) });
      const readAsAgent: ReadAsAgent = bindAgentRead(authorizeAgent, delegations.rootCollaborationEnabled,
        (reader, query) => queryFacts({ kind: "agent", reader }, query));
      let lookup: ((id: string) => { streamId: string; connectionId: string | undefined }[]) | undefined;
      const diagnostics = bindAgentRead(authorizeAgent, delegations.rootCollaborationEnabled,
        async (reader, query: DiagnosticQuery) => {
          await host.threadRead.authorizeLocalRead(reader.threadId);
          const result = await queryDiagnostics(paths.stateDir, lookup?.(reader.threadId), query);
          await host.threadRead.authorizeLocalRead(reader.threadId);
          return result;
        });
      const handler = createOrchestrationHandler({
        diagnostics,
        sessions, board, jobs: host.jobs, previews: host.jobPreviews, store: delegations, facade: host.orchestration.facade, presets: host.presets,
        now: () => new Date().toISOString(), runDetails: readAsAgent,
      });
      const mcp = createMcpServer(sessions, handler);
      const transport = yield* makeHttpTransport(providerDrivers, port, session, queryRunDetails, mcp, measurement, diagnosticsStateDir)
        .pipe(Effect.provide(context));
      lookup = transport.diagnosticAssociationsForThread;
      sessions.endpointUrl = transport.url + MCP_PATH;
      yield* Deferred.succeed(mountSelector, role => sessions.mountFor(role));
      ready?.();
      measurement?.hostReady();
      return { ...transport, queryRunDetails, measurementStatus: measurement?.snapshot };
    }).pipe(Effect.provide(settingsLayer), Effect.provide(node));
  });
