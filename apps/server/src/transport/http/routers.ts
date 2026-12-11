import type { ProviderDriverRegistry } from "../../providers/driver-registry.ts";
import { gitDiffPatch } from "../../runtime/workspace-git-diff.ts";
import { gitDiffSummary } from "../../runtime/git-diff-summary.ts";
import { implement } from "@orpc/server";
import { LOCAL_COMMAND_SCOPE, defaultServerSettings, settingsContract, filesystemContract, healthContract, projectsContract, providersContract, threadsContract } from "@workloom/contracts";
import { Effect } from "effect";
import type { EditableConfigResolver, SettingsService } from "../../settings/settings-service.ts";
import type { ProviderRegistry } from "../../providers/provider-registry.ts";
import { browseDirectories } from "../../runtime/filesystem.ts";
import type { RuntimeHost } from "../../runtime/runtime-host.ts";
import { booleanQuery, integerQuery } from "./query.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { runtimeResponse } from "./error-mapper.ts";

type RequestContext = { signal: AbortSignal };

export function createRouter(drivers: ProviderDriverRegistry, host: typeof RuntimeHost.Service, registry: typeof ProviderRegistry.Service, service: typeof SettingsService.Service) {
  const resolver: EditableConfigResolver = drivers;
  const validate = drivers.validateSettings.bind(drivers);
  const settings = implement(settingsContract).$context<RequestContext>();
  const providers = implement(providersContract).$context<RequestContext>();
  const filesystem = implement(filesystemContract).$context<RequestContext>();
  // The loopback Host serves one local user; guardWrite checks project mutations before routing.
  const projects = implement(projectsContract).$context<RequestContext>();
  const threads = implement(threadsContract).$context<RequestContext>();
  return {
    settings: {
      get: settings.get.handler(() => service.get(resolver)),
      update: settings.update.handler(async ({ input }) => {
        const result = await service.update(input.body, validate, resolver);
        if (input.body.providerInstances) await Effect.runPromise(registry.listSnapshots);
        return result;
      }),
      resetWorkbench: settings.resetWorkbench.handler(() => service.update({workbench: defaultServerSettings.workbench}, validate, resolver)),
      reload: settings.reload.handler(() => service.reload(resolver)),
      overwriteDefaults: settings.overwriteDefaults.handler(() => service.overwriteDefaults(resolver)),
    },
    health: implement(healthContract).handler(() => ({ status: "ok" })),
    filesystem: {
      browseDirectories: filesystem.browseDirectories.handler(({ input: { query }, context }) =>
        runtimeResponse(() => browseDirectories(query.path, context.signal))),
    },
    providers: {
      list: providers.list.handler(({ context }) => runtimeResponse(async () => ({ providers: await Effect.runPromise(registry.listSnapshots.pipe(Effect.timeout("15 seconds")), { signal: context.signal }) }))),
      refresh: providers.refresh.handler(({ context }) => runtimeResponse(async () => ({ providers: await Effect.runPromise(registry.refreshAll, { signal: context.signal }) }))),
    },
    projects: {
      removeWorktree: projects.removeWorktree.handler(({ input: { params, body } }) => runtimeResponse(() => host.projects.removeWorktree(params.projectId, params.worktreeId, body))),
      checkoutBranch: projects.checkoutBranch.handler(({ input: { params, body } }) => runtimeResponse(() => host.projects.checkoutBranch(params.projectId, body))),
      syncBranches: projects.syncBranches.handler(({ input: { params } }) => runtimeResponse(() => host.projects.syncBranches(params.projectId))),
      listBranches: projects.listBranches.handler(({ input: { params } }) => runtimeResponse(() => host.projects.listBranches(params.projectId))),
      gitOverview: projects.gitOverview.handler(({ input: { params } }) => runtimeResponse(() => host.projects.gitOverview(params.projectId))),
      searchFiles: projects.searchFiles.handler(({ input: { params, query } }) => runtimeResponse(() => host.projects.searchFiles(params.projectId, query))),
      list: projects.list.handler(() => runtimeResponse(() => host.projects.list())),
      register: projects.register.handler(({ input: { body } }) => runtimeResponse(() => host.projects.register(body))),
      create: projects.create.handler(({ input: { body } }) => runtimeResponse(() => host.projects.create(body))),
      update: projects.update.handler(({ input: { params, body } }) => runtimeResponse(() => host.projects.update(params.projectId, body.name))),
      archive: projects.archive.handler(({ input: { params } }) => runtimeResponse(() => host.projects.archive(params.projectId))),
      restore: projects.restore.handler(({ input: { params } }) => runtimeResponse(() => host.projects.restore(params.projectId))),
      listWorktreeSlots: projects.listWorktreeSlots.handler(({ input: { params } }) =>
        runtimeResponse(() => host.projects.listSlots(params.projectId))),
      registerWorktreeSlot: projects.registerWorktreeSlot.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.projects.registerSlot(params.projectId, body))),
    },
    threads: {
      gitDiffPatch: threads.gitDiffPatch.handler(({ input: { params, query } }) => runtimeResponse(async () => gitDiffPatch(await host.workspaceImageRoot(params.threadId), query, params.threadId))),
      gitDiffSummary: threads.gitDiffSummary.handler(({ input: { params, query } }) => runtimeResponse(async () => gitDiffSummary(await host.workspaceImageRoot(params.threadId), query, params.threadId))),
      list: threads.list.handler(({ input: { query } }) => runtimeResponse(() => host.threadRead.list({
        ...(query.settled === undefined ? {} : { settled: booleanQuery(query.settled) }),
        limit: integerQuery(query.limit, 100),
        ...(query.afterUpdatedAt && query.afterId && { after: { updatedAt: query.afterUpdatedAt, threadId: query.afterId } }),
      }))),
      forkFromRun: threads.forkFromRun.handler(({ input: { params, body } }) => runtimeResponse(() => host.forkFromRun(params.threadId, params.runId, body.targetThreadId))),
      launch: threads.launch.handler(({ input: { body } }) =>
        runtimeResponse(() => host.launchThread({ ...body, scope: LOCAL_COMMAND_SCOPE }))),
      snapshot: threads.snapshot.handler(({ input: { params, query }, context }) => runtimeResponse(async () => {
        const snapshot = await host.threadRead.snapshot(params.threadId, booleanQuery(query.includeHistory), context.signal, query.runsLimit ? { limit: integerQuery(query.runsLimit, 100), details: booleanQuery(query.details), ...(query.runsOffset !== undefined && { offset: integerQuery(query.runsOffset, 0) }) } : undefined);
        if (!snapshot) throw new RuntimeError("Thread:NotFound");
        if (!booleanQuery(query.includeInputs, true)) {
          const { inputs: _inputs, ...metadata } = snapshot;
          return metadata;
        }
        return snapshot;
      })),
      changes: threads.changes.handler(({ input: { params, query } }) => runtimeResponse(() => host.threadRead.changes({ threadId: params.threadId, afterSeq: integerQuery(query.afterSeq, 0), limit: integerQuery(query.limit, 100) }))),
      respondRequest: threads.respondRequest.handler(({ input: { params, body }, context }) =>
        runtimeResponse(() => host.respondRequest(params.threadId, params.requestId, body, context.signal))),
      setBinding: threads.setBinding.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.setBinding(params.threadId, body))),
      rename: threads.rename.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.rename(params.threadId, body.title))),
      send: threads.send.handler(({ input: { params, body }, context }) =>
        runtimeResponse(() => host.sendMessage({ ...params, ...body, scope: LOCAL_COMMAND_SCOPE }, context.signal))),
      archive: threads.archive.handler(({ input: { params } }) => runtimeResponse(() => host.archive(params.threadId))),
      restore: threads.restore.handler(({ input: { params } }) => runtimeResponse(() => host.restore(params.threadId))),
      settle: threads.settle.handler(({ input: { params } }) =>
        runtimeResponse(() => host.settle(params.threadId))),
      unsettle: threads.unsettle.handler(({ input: { params } }) =>
        runtimeResponse(() => host.unsettle(params.threadId))),
      resumeThread: threads.resumeThread.handler(({ input: { params, body } }) => runtimeResponse(() => host.resumeThread(params.threadId, body.commandId))),
      queueAction: threads.queueAction.handler(({ input: { params, body }, context }) =>
        runtimeResponse(() => host.queueAction(params.threadId, params.inputId, body, context.signal))),
      cancelRun: threads.cancelRun.handler(({ input: { params } }) =>
        runtimeResponse(() => host.cancelRun(params.threadId, params.runId))),
    },
  };
}
