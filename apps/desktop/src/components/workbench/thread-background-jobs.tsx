import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RevealJobs } from "@/features/thread/run-jobs";
import { useContext, type ComponentProps } from "react";
import { threads } from "@/features/thread/api";
import { requestJobControl } from "@/features/thread/job-restart";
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
  return <FloatingJobs {...shell} threadId={threadId} controlsEnabled={enabled} taskProgress={taskProgress}
    jobs={data?.jobs ?? (enabled && query.isError ? "error" : enabled && query.isPending && reveal?.threadId === threadId ? "loading" : [])}
    snapshots={data?.snapshots ?? []}
    refresh={() => void query.refetch()}
    execute={async (owner, id, action) => {
      if (!enabled || owner !== threadId) throw new Error("任务不可用");
      const write = async (body: Parameters<typeof threads.controlJob>[1]) => {
        try {
          return await threads.controlJob(owner, body);
        } finally {
          void client.invalidateQueries({ queryKey });
        }
      };
      const read = async () => (await query.refetch({ throwOnError: true })).data;
      await requestJobControl(owner, id, action, write, read);
    }}
    renderConversation={(content, ...args) =>
      <RunJobs.Provider value={content}>{renderParent(...args)}</RunJobs.Provider>}
  />;
}
