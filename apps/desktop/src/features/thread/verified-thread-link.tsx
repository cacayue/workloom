import { useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { threads } from "./api";
import { MarkdownLinks } from "./markdown-links";
import { ThreadReferenceLink } from "./thread-reference";

export function useReference(target: string, source: string, inputId?: string) {
  // A grant belongs to the input, but the Host rechecks the current workspace on each read.
  const { binding } = useContext(MarkdownLinks);
  const to = binding?.(target);
  const from = binding?.(source);
  return useQuery({
    queryKey: ["thread-reference", target, source, inputId, to?.projectId, to?.worktreeId, from?.projectId, from?.worktreeId],
    queryFn: ({ signal }) => threads.reference(target, source, signal, inputId),
    enabled: !!target && target !== "__draft__",
    retry: false, gcTime: 0,
  });
}

export function VerifiedThreadLink({ target, source, inputId }: { target: string; source: string; inputId?: string | null | undefined }) {
  const { openThread } = useContext(MarkdownLinks);
  const query = useReference(target, source, inputId ?? undefined);
  if (query.isPending) return null;
  // A pending input has no grant yet. Never label it with a previous input's cutoff.
  return <ThreadReferenceLink showCutoff={inputId !== null} reference={query.isError ? { status: "unavailable" } : query.data}
    onOpen={async () => {
      const result = await query.refetch();
      if (result.isSuccess && result.data.status !== "unavailable") openThread?.(result.data.threadId);
    }} />;
}
