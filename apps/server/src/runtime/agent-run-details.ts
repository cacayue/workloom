import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import type { ReadAsAgent, RunDetailsReader } from "../shared/ports/run-details.ts";
import type { RuntimeStores } from "../shared/ports/runtime-stores.ts";
import { BoardError } from "../shared/ports/working-board.ts";

export function bindAgentRunDetails(
  authorizeAgent: RuntimeStores["authorizeAgent"],
  rootCollaborationEnabled: RuntimeStores["delegations"]["rootCollaborationEnabled"],
  read: (reader: RunDetailsReader, query: RunDetailsQuery) => Promise<RunDetailsPage>,
): ReadAsAgent {
  return async (session, query) => {
    const { threadId, instanceId, providerSessionId } = session;
    const authorize = () => {
      session.assertLive();
      const scope = authorizeAgent({ threadId, instanceId, providerSessionId });
      if ((session.scope === "board") !== (scope.rootId !== threadId) ||
          (session.scope === "parent" && !rootCollaborationEnabled(threadId))) {
        throw new BoardError("caller_not_authorized");
      }
      return scope;
    };
    let scope = authorize();
    const { runId, attemptId } = scope;
    const recheck = () => {
      scope = authorize();
      if (scope.runId !== runId || scope.attemptId !== attemptId) throw new BoardError("caller_not_authorized");
    };
    const page = await read({
      key: JSON.stringify([session.sessionKey, runId, attemptId]),
      threadId,
      // A bounded reference never grants access to the whole ledger.
      canRead: id => id === threadId || (session.scope === "parent" && scope.members.has(id)),
      recheck,
    }, query);
    recheck();
    return page;
  };
}
