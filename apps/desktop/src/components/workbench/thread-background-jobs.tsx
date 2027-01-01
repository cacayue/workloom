import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RevealJobs } from "@/features/thread/run-jobs";
import { useContext, type ComponentProps } from "react";
import { threads } from "@/features/thread/api";
import { RunJobs } from "@/features/thread/run-jobs";
import { FloatingJobs } from "./floating-jobs";
import type { WorkingBoardWorkbench } from "./working-board";

export function ThreadBackgroundJobs({ threadId, enabled, running, taskProgress, renderParent, ...shell }:
  ComponentProps<typeof WorkingBoardWorkbench> & {
    threadId: string;
    enabled: boolean;
    running: boolean;
    taskProgress?: ComponentProps<typeof FloatingJobs>["taskProgress"];
  }) {
  const reveal = useContext(RevealJobs);
  const client = useQueryClient();
  const queryKey = ["background-jobs", threadId];
  const query = useQuery({
    queryKey, enabled, retry: false, gcTime: 0,
    queryFn: ({ signal }) => threads.jobs(threadId, signal),
    refetchInterval: state => running || state.state.data?.jobs.some(job =>
      ["ready", "running", "starting"].includes(job.status)) ? 2000 : 15000,
  });
  const data = enabled && !query.isError ? query.data : undefined;
  return <FloatingJobs {...shell} threadId={threadId} taskProgress={taskProgress}
    jobs={data?.jobs ?? (enabled && query.isError ? "error" : enabled && query.isPending && reveal?.threadId === threadId ? "loading" : [])}
    snapshots={data?.snapshots ?? []}
    refresh={() => void query.refetch()}
    execute={async (owner, id, action) => {
      if (!enabled || owner !== threadId) throw new Error("任务不可用");
      const view = await threads.controlJob(owner, { id, action: action === "stop" ? "stop" : "restart" });
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, view);
    }}
    renderConversation={(content, dock, inspect) =>
      <RunJobs.Provider value={content}>{renderParent(dock, inspect)}</RunJobs.Provider>}
  />;
}
