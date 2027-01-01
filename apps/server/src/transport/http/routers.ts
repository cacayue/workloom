import { legacyCitationSnapshot } from "./citation-projection.ts";
import { WorkspacePreviewRegistry } from "./workspace-files.ts";
import { usageSummary } from "../../runtime/usage-summary.ts";
import { configure } from "../../runtime/configuration-assistant.ts";
import type { TransportMeasurement } from "../../shared/measurement.ts";
import type { QueryRunDetails } from "../../shared/ports/run-details.ts";
import type { ProviderDriverRegistry } from "../../providers/driver-registry.ts";
import { gitDiffPatch } from "../../runtime/workspace-git-diff.ts";
import { gitDiffSummary } from "../../runtime/git-diff-summary.ts";
import { implement, ORPCError } from "@orpc/server";
import { CITATION_VERSION, LOCAL_COMMAND_SCOPE, defaultServerSettings, settingsContract, filesystemContract, healthContract, presetsContract, projectsContract, providersContract, runDetailsContract, threadsContract, traceContract, usageContract, type ProviderDriverInfo, type ServerProvider, type ThreadSnapshotWithHistory } from "@workloom/contracts";
import { Effect, Fiber } from "effect";
import type { EditableConfigResolver, SettingsService } from "../../settings/settings-service.ts";
import { providersRouteTimeoutMs, type ProviderRegistry } from "../../providers/provider-registry.ts";
import { browseDirectories } from "../../runtime/filesystem.ts";
import type { RuntimeHost } from "../../runtime/runtime-host.ts";
import { booleanQuery, integerQuery } from "./query.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { OrchestrationFacadeError } from "../../runtime/orchestration-facade.ts";
import { BoardError } from "../../shared/ports/working-board.ts";
import { runtimeResponse } from "./error-mapper.ts";

function facadeResponse<T>(action: () => T | Promise<T>): Promise<T> {
  return runtimeResponse(async () => {
    try {
      return await action();
    } catch (error) {
      if (error instanceof OrchestrationFacadeError) {
        const status = error.code === "not_found" ? "NOT_FOUND"
          : error.code === "caller_not_authorized" ? "FORBIDDEN"
          : error.code === "invalid_arguments" ? "BAD_REQUEST"
          : "CONFLICT";
        throw new ORPCError(status, { data: { error: { code: error.code, message: error.message } } });
      }
      throw error;
    }
  });
}

type RequestContext = { signal: AbortSignal; validated?: (() => void) | undefined };

function providerResponse(read: Effect.Effect<readonly ServerProvider[], unknown>, drivers: readonly ProviderDriverInfo[], signal: AbortSignal) {
  return runtimeResponse(() => Effect.runPromise(Effect.gen(function* () {
    const worker = yield* Effect.forkDetach(read);
    const deadline = Effect.sleep(providersRouteTimeoutMs()).pipe(Effect.andThen(Effect.fail(new ORPCError("SERVICE_UNAVAILABLE", {
      data: { error: { code: "Provider:Unavailable", message: "Provider 检测超时，请重试。" } },
    }))));
    const providers = yield* Fiber.join(worker).pipe(Effect.raceFirst(deadline), Effect.ensuring(Effect.forkDetach(Fiber.interrupt(worker))));
    return { providers, drivers };
  }), { signal }));
}

export function createRouter(drivers: ProviderDriverRegistry, host: typeof RuntimeHost.Service, registry: typeof ProviderRegistry.Service, service: typeof SettingsService.Service, queryRunDetails: QueryRunDetails, measurement?: TransportMeasurement, previews = new WorkspacePreviewRegistry()) {
  const resolver: EditableConfigResolver = drivers;
  const validate = drivers.validateSettings.bind(drivers);
  const settings = implement(settingsContract).$context<RequestContext>();
  const providers = implement(providersContract).$context<RequestContext>();
  const filesystem = implement(filesystemContract).$context<RequestContext>();
  // The loopback Host serves one local user; guardWrite checks project mutations before routing.
  const projects = implement(projectsContract).$context<RequestContext>();
  const presets = implement(presetsContract).$context<RequestContext>();
  const threads = implement(threadsContract).$context<RequestContext>();
  const trace = implement(traceContract).$context<RequestContext>();
  const usage = implement(usageContract).$context<RequestContext>();
  const runDetails = implement(runDetailsContract).$context<RequestContext>();
  return {
    runDetails: {
      insights: runDetails.insights.handler(({ input: { body } }) =>
        runtimeResponse(() => host.readConversationInsights(body))),
      query: runDetails.query.handler(({ input: { body } }) =>
        runtimeResponse(() => queryRunDetails(body, body.cursor, body.limit))),
    },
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
    health: implement(healthContract).handler(() => ({ status: "ok", recoveryCommandEpoch: host.recoveryCommandEpoch })),
    filesystem: {
      browseDirectories: filesystem.browseDirectories.handler(({ input: { query }, context }) =>
        runtimeResponse(() => browseDirectories(query.path, context.signal))),
    },
    providers: {
      workspace: providers.workspace.handler(({ input: { body } }) => runtimeResponse(async () => {
        const { instanceId, cwd, execution, includeSkills } = body;
        if (execution && execution.selection.instanceId !== instanceId)
          throw new ORPCError("BAD_REQUEST", { message: "Execution selection does not match the requested instance." });
        const invalid = await host.checkComposerTarget(body);
        const { instance, snapshot } = await registry.composer(instanceId);
        const base = { instanceId, cwd, ...invalid, checkedAt: new Date().toISOString(),
          slashCommands: instance.executeCommand ? snapshot.slashCommands : [] };
        const readSkills = async () => instance.workspaceSkills ? await instance.workspaceSkills(cwd) : snapshot.skills;
        if (!execution) return { ...base, skills: await readSkills() };
        if (includeSkills === false) return { ...base, executionChecked: true as const, skills: [], skillCatalogStatus: "not_requested" as const };
        const skills = await readSkills().catch(() => null);
        return { ...base, executionChecked: true as const, skills: skills ?? [],
          skillCatalogStatus: skills === null ? "unavailable" as const : "available" as const };
      })),
      command: providers.command.handler(({ input: { body }, context }) => runtimeResponse(async () => {
        const { instance, snapshot } = await registry.composer(body.instanceId);
        if (!instance.executeCommand || !snapshot.slashCommands.some(command => command.name === body.name))
          throw new ORPCError("BAD_REQUEST", { message: "Unsupported provider command" });
        await host.checkComposerTarget(body);
        const result = await instance.executeCommand(body.cwd, body.name, context.signal);
        return { ...body, result, completedAt: new Date().toISOString() };
      })),
      auth: providers.auth.handler(({input:{body}})=>runtimeResponse(async () => {
        if (!registry.login) throw new RuntimeError("Runtime:ModelUnavailable");
        return registry.login(body);
      })),
      list: providers.list.handler(({ context }) => providerResponse(registry.listSnapshots, drivers.listDrivers(), context.signal)),
      refresh: providers.refresh.handler(({ context }) => providerResponse(registry.refreshAll, drivers.listDrivers(), context.signal)),
      refreshInstance: providers.refreshInstance.handler(({ input: { body }, context }) =>
        providerResponse(registry.refreshOne(body.instanceId, body.model), drivers.listDrivers(), context.signal)),
    },
    usage: {
      trace: trace.handler(({ input: { body } }) => runtimeResponse(() => host.trace(body))),
      summary: usage.summary.handler(({ input: { query }, context }) => runtimeResponse(async () => {
        const snapshots = registry.cachedSnapshots ? await Effect.runPromise(registry.cachedSnapshots, { signal: context.signal }) : [];
        const summary = await host.usageSummary({
          ...query,
          limit: integerQuery(query.limit, 50),
        });
        return usageSummary(summary, snapshots, query.instanceId);
      })),
    },
    projects: {
      forgetMissingWorktrees: projects.forgetMissingWorktrees.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.projects.forgetMissingWorktrees(params.projectId, body.staleIds))),
      removeWorktree: projects.removeWorktree.handler(({ input: { params, body } }) => runtimeResponse(() => host.projects.removeWorktree(params.projectId, params.worktreeId, body))),
      checkoutBranch: projects.checkoutBranch.handler(({ input: { params, body } }) => runtimeResponse(() => host.projects.checkoutBranch(params.projectId, body))),
      syncBranches: projects.syncBranches.handler(({ input: { params } }) => runtimeResponse(() => host.projects.syncBranches(params.projectId))),
      listBranches: projects.listBranches.handler(({ input: { params } }) => runtimeResponse(() => host.projects.listBranches(params.projectId))),
      gitAdoption: projects.gitAdoption.handler(({ input: { params } }) =>
        runtimeResponse(() => host.projects.gitAdoption(params.projectId))),
      adoptGit: projects.adoptGit.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.projects.adoptGit(params.projectId, body))),
      gitOverview: projects.gitOverview.handler(({ input: { params } }) => runtimeResponse(() => host.projects.gitOverview(params.projectId))),
      localSessions: projects.localSessions.handler(({ input: { params } }) =>
        runtimeResponse(() => host.projects.localSessions(params.projectId))),
      importSession: projects.importSession.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.projects.importSession(params.projectId, body))),
      searchFiles: projects.searchFiles.handler(({ input: { params, query } }) => runtimeResponse(() => host.projects.searchFiles(params.projectId, query))),
      list: projects.list.handler(() => runtimeResponse(() => host.projects.list())),
      register: projects.register.handler(({ input: { body } }) => runtimeResponse(() => host.projects.register(body))),
      create: projects.create.handler(({ input: { body } }) => runtimeResponse(() => host.projects.create(body))),
      update: projects.update.handler(({ input: { params, body } }) => runtimeResponse(() =>
        "name" in body ? host.projects.update(params.projectId, body.name)
          : host.projects.relocate(params.projectId, body.expectedRoot, body.workspaceRoot))),
      archive: projects.archive.handler(({ input: { params } }) => runtimeResponse(() => host.projects.archive(params.projectId))),
      restore: projects.restore.handler(({ input: { params } }) => runtimeResponse(() => host.projects.restore(params.projectId))),
      listWorktreeSlots: projects.listWorktreeSlots.handler(({ input: { params } }) =>
        runtimeResponse(() => host.projects.listSlots(params.projectId))),
      registerWorktreeSlot: projects.registerWorktreeSlot.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.projects.registerSlot(params.projectId, body))),
    },
    presets: {
      configure: presets.configure.handler(({ input, context }) => runtimeResponse(() => configure(host, registry, input.body, context.signal))),
      getCatalog: presets.getCatalog.handler(({ input }) =>
        runtimeResponse(() => host.presets.getCatalog(input.query?.projectId))),
      listPresets: presets.listPresets.handler(({ input }) =>
        runtimeResponse(() => host.presets.listPresets(input.query?.projectId))),
      getPreset: presets.getPreset.handler(({ input: { params, query } }) =>
        runtimeResponse(() => host.presets.getPreset(params.presetId, query?.projectId))),
      savePreset: presets.savePreset.handler(({ input: { body } }) =>
        runtimeResponse(() => host.presets.savePreset(body))),
      deletePreset: presets.deletePreset.handler(({ input: { params } }) =>
        runtimeResponse(() => host.presets.deletePreset(params.presetId))),
      listCrews: presets.listCrews.handler(({ input }) =>
        runtimeResponse(() => host.presets.listCrews(input.query?.projectId))),
      getCrew: presets.getCrew.handler(({ input: { params, query } }) =>
        runtimeResponse(() => host.presets.getCrew(params.crewId, query?.projectId))),
      saveCrew: presets.saveCrew.handler(({ input: { body } }) =>
        runtimeResponse(() => host.presets.saveCrew(body))),
      deleteCrew: presets.deleteCrew.handler(({ input: { params } }) =>
        runtimeResponse(() => host.presets.deleteCrew(params.crewId))),
      discoverCatalog: presets.discoverCatalog.handler(({ input: { query, body } }) =>
        runtimeResponse(() => host.presets.discoverCatalog(body, query?.projectId))),
    },
    threads: {
      gitDiffPatch: threads.gitDiffPatch.handler(({ input: { params, query } }) => runtimeResponse(async () => gitDiffPatch(await host.workspaceImageRoot(params.threadId), query, params.threadId))),
      gitDiffSummary: threads.gitDiffSummary.handler(({ input: { params, query } }) => runtimeResponse(async () => gitDiffSummary(await host.workspaceImageRoot(params.threadId), query, params.threadId))),
      list: threads.list.handler(({ input: { query } }) => runtimeResponse(() => host.threadRead.list({
        ...(query.settled === undefined ? {} : { settled: booleanQuery(query.settled) }),
        limit: integerQuery(query.limit, 100),
        ...(query.afterUpdatedAt && query.afterId && { after: { updatedAt: query.afterUpdatedAt, threadId: query.afterId } }),
      }))),
      rewind: threads.rewind.handler(({ input: { params, body } }) => runtimeResponse(() => host.rewind(params.threadId, params.runId, body))),
      forkFromRun: threads.forkFromRun.handler(({ input: { params, body } }) => runtimeResponse(() => host.forkFromRun(params.threadId, params.runId, body.targetThreadId))),
      launch: threads.launch.handler(({ input: { body }, context }) => {
        context.validated?.();
        return runtimeResponse(() => host.launchThread({ ...body, scope: LOCAL_COMMAND_SCOPE }));
      }),
      historyImport: threads.historyImport.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.historyImport(params.threadId, body))),
      reference: threads.reference.handler(({ input: { params, query }, context }) =>
        runtimeResponse(() => host.readReference(params.threadId, query.sourceId, query.inputId, context.signal, query.preview === "true"))),
      snapshot: threads.snapshot.handler(({ input: { params, query }, context }) => runtimeResponse(async () => {
        const page = query.runsLimit ? {
          limit: integerQuery(query.runsLimit, 100), details: booleanQuery(query.details),
          ...(query.runsOffset !== undefined && { offset: integerQuery(query.runsOffset, 0) }),
        } : undefined;
        const snapshot = await host.threadRead.snapshot(params.threadId, booleanQuery(query.includeHistory), context.signal, page, query.followUpCommandId);
        if (!snapshot) throw new RuntimeError("Thread:NotFound");
        const view: ThreadSnapshotWithHistory = query.citationVersion === String(CITATION_VERSION)
          ? { ...snapshot, citationVersion: CITATION_VERSION } : legacyCitationSnapshot(snapshot);
        const fenced = { ...view, lifecycleFence: true as const, renameFence: true as const };
        if (!booleanQuery(query.includeInputs, true)) {
          const { inputs: _inputs, ...metadata } = fenced;
          return metadata;
        }
        return fenced;
      })),
      previewGitRefVerification: threads.previewGitRefVerification.handler(({ input: { params } }) =>
        runtimeResponse(() => host.previewGitRefVerification(params))),
      verifyGitRef: threads.verifyGitRef.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.verifyGitRef(params, body))),
      executionOutcomes: threads.executionOutcomes.handler(({ input: { params } }) => runtimeResponse(async () => {
        const result = await host.threadRead.executionOutcomes(params.threadId, params.runId);
        if (!result) throw new RuntimeError("Thread:NotFound");
        return result;
      })),
      changes: threads.changes.handler(({ input: { params, query } }) => runtimeResponse(() => host.threadRead.changes({ threadId: params.threadId, afterSeq: integerQuery(query.afterSeq, 0), limit: integerQuery(query.limit, 100) }))),
      respondRequest: threads.respondRequest.handler(({ input: { params, body }, context }) =>
        runtimeResponse(async () => {
          const end = body.kind === "approval" ? measurement?.start({ source: "host", stage: "approval" }) : undefined;
          try {
            return await host.respondRequest(params.threadId, params.requestId, body, context.signal);
          } finally {
            end?.();
          }
        })),
      setBinding: threads.setBinding.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.setBinding(params.threadId, body))),
      rename: threads.rename.handler(({ input: { params, body, query } }) =>
        runtimeResponse(() => host.rename(params.threadId, body.title, query?.expectedThroughSeq === undefined ? undefined : Number(query.expectedThroughSeq)))),
      send: threads.send.handler(({ input: { params, query, body }, context }) => {
        context.validated?.();
        return runtimeResponse(() => host.sendMessage({ ...params, ...body, ...query, scope: LOCAL_COMMAND_SCOPE }, context.signal));
      }),
      deleteThread: threads.deleteThread.handler(({ input: { params, query } }) => runtimeResponse(() => host.deleteThread(params.threadId, query?.expectedThroughSeq === undefined ? undefined : Number(query.expectedThroughSeq)))),
      archive: threads.archive.handler(({ input: { params, query } }) => runtimeResponse(() => host.archive(params.threadId, query?.expectedThroughSeq === undefined ? undefined : Number(query.expectedThroughSeq)))),
      restore: threads.restore.handler(({ input: { params, query } }) => runtimeResponse(() => host.restore(params.threadId, query?.expectedThroughSeq === undefined ? undefined : Number(query.expectedThroughSeq)))),
      settle: threads.settle.handler(({ input: { params, query } }) =>
        runtimeResponse(() => host.settle(params.threadId, query?.expectedThroughSeq === undefined ? undefined : Number(query.expectedThroughSeq)))),
      unsettle: threads.unsettle.handler(({ input: { params, query } }) =>
        runtimeResponse(() => host.unsettle(params.threadId, query?.expectedThroughSeq === undefined ? undefined : Number(query.expectedThroughSeq)))),
      resumeThread: threads.resumeThread.handler(({ input: { params, body } }) => runtimeResponse(() => host.resumeThread(params.threadId, body.commandId, body.expectedTarget))),
      queueAction: threads.queueAction.handler(({ input: { params, body }, context }) =>
        runtimeResponse(() => host.queueAction(params.threadId, params.inputId, body, context.signal))),
      cancelRun: threads.cancelRun.handler(({ input: { params } }) =>
        runtimeResponse(() => host.cancelRun(params.threadId, params.runId))),
      previewMemberFollowUpPolicy: threads.previewMemberFollowUpPolicy.handler(({ input: { params, body } }) =>
        facadeResponse(() => host.orchestration.facade.previewMemberFollowUpPolicy(params.threadId, params.childThreadId, body))),
      readMemberFollowUpReceipt: threads.readMemberFollowUpReceipt.handler(({ input: { params } }) =>
        facadeResponse(() => host.orchestration.facade.readMemberFollowUpReceipt(params.threadId, params.childThreadId, params.commandId))),
      sendFollowUp: threads.sendFollowUp.handler(({ input: { params, body }, context }) => {
        context.validated?.();
        return facadeResponse(() => host.orchestration.facade.sendFollowUp(params.threadId, body));
      }),
      readThreadSegment: threads.readThreadSegment.handler(({ input: { params, body } }) =>
        facadeResponse(() => host.orchestration.facade.readThreadSegment(params.threadId, body))),
      jobs: threads.jobs.handler(({ input: { params } }) =>
        runtimeResponse(() => host.jobView(params.threadId, previews.issue.bind(previews)))),
      controlJob: threads.controlJob.handler(({ input: { params, body } }) =>
        runtimeResponse(() => host.jobView(params.threadId, previews.issue.bind(previews), body))),
      boardSource: threads.boardSource.handler(({ input: { params, body } }) => runtimeResponse(() => host.readBoardSource(params.threadId, body))),
      board: threads.board.handler(({ input: { params } }) => runtimeResponse(() => host.readBoard(params.threadId))),
      respondProposal: threads.respondProposal.handler(({ input: { params, body } }) => runtimeResponse(async () => {
        try {
          return await host.respondProposal(params.threadId, params.blockId, body);
        } catch (error) {
          if (error instanceof BoardError) {
            const status = error.code === "caller_not_authorized" ? "FORBIDDEN"
              : error.code === "not_found" ? "NOT_FOUND"
              : error.code === "invalid_arguments" ? "BAD_REQUEST"
              : "CONFLICT";
            throw new ORPCError(status, { data: { error: { code: `Board:${error.code}`, message: error.code } } });
          }
          throw error;
        }
      })),
      listDelegations: threads.listDelegations.handler(({ input: { params, query } }) =>
        runtimeResponse(async () => {
          await host.threadRead.authorizeLocalRead(params.threadId);
          const list = host.orchestration.facade.list(params.threadId, {
            ...(query?.includeTerminal !== undefined && { includeTerminal: booleanQuery(query.includeTerminal) }),
          });
          const allowed = await host.threadRead.readableIds(list.items.map(item => item.childThreadId));
          await host.threadRead.authorizeLocalRead(params.threadId);
          return { ...list, items: list.items.filter(item => allowed.has(item.childThreadId)) };
        })),
      listMembers: threads.listMembers.handler(({ input: { params, query } }) =>
        facadeResponse(() => host.orchestration.facade.listMembers(params.threadId, {
          ...(query?.includeTerminal !== undefined && { includeTerminal: booleanQuery(query.includeTerminal) }),
          ...(query?.childThreadId !== undefined && { childThreadId: query.childThreadId }),
          ...(query?.accessOnly === "true" && { accessOnly: true }),
        }))),
      readMemberDetail: threads.readMemberDetail.handler(({ input: { params } }) =>
        facadeResponse(() => host.orchestration.facade.readMemberDetail(params.threadId, params.childThreadId))),
      readMemberAccess: threads.readMemberAccess.handler(({ input: { params, query } }) =>
        facadeResponse(() => host.orchestration.facade.readMemberAccess(params.threadId, params.childThreadId, query?.delegationId))),
      checkMemberReuse: threads.checkMemberReuse.handler(({ input: { params } }) =>
        facadeResponse(() => host.orchestration.facade.checkMemberReuse(params.threadId, params.childThreadId))),
      readDelegationResult: threads.readDelegationResult.handler(({ input: { params, query } }) =>
        runtimeResponse(async () => {
          try {
            return await host.orchestration.facade.readResult(
              params.threadId,
              { delegationId: params.delegationId, ...(query?.boundRunId && { boundRunId: query.boundRunId }) },
              "readonly_view",
            );
          } catch (error) {
            if (error instanceof OrchestrationFacadeError && error.code === "not_found") {
              throw new ORPCError("NOT_FOUND", { data: { error: { code: "Delegation:NotFound", message: "委派记录不存在" } } });
            }
            throw error;
          }
        })),
      cancelDelegation: threads.cancelDelegation.handler(({ input: { params } }) =>
        runtimeResponse(async () => {
          try {
            return await host.orchestration.facade.cancel(params.threadId, { delegationId: params.delegationId });
          } catch (error) {
            if (error instanceof OrchestrationFacadeError && error.code === "not_found") {
              throw new ORPCError("NOT_FOUND", { data: { error: { code: "Delegation:NotFound", message: "委派记录不存在" } } });
            }
            throw error;
          }
        })),
      interruptDelegation: threads.interruptDelegation.handler(({ input: { params, body } }) =>
        facadeResponse(() => host.orchestration.facade.interrupt(params.threadId, { delegationId: params.delegationId }, body))),
      recordDelegationDisposition: threads.recordDelegationDisposition.handler(({ input: { params, body } }) =>
        facadeResponse(() => host.orchestration.facade.recordDisposition(params.threadId, { delegationId: params.delegationId }, body))),
      registerDelegationDeliverables: threads.registerDelegationDeliverables.handler(({ input: { params, body } }) =>
        facadeResponse(() => host.orchestration.facade.registerDeliverables(params.threadId, { delegationId: params.delegationId }, body))),
      resolveTarget: threads.resolveTarget.handler(({ input: { body } }) =>
        runtimeResponse(() => host.resolvePresetTarget(body))),
    },
  };
}
