import { useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import { threads } from "./api";
import { MarkdownLinks } from "./markdown-links";
import { ThreadReferenceLink } from "./thread-reference";

export function useReference(target: string, source: string) {
  return useQuery({
    queryKey: ["thread-reference", target, source],
    queryFn: ({ signal }) => threads.reference(target, source, signal),
    enabled: !!target && target !== "__draft__",
    retry: false, gcTime: 0,
  });
}

export function VerifiedThreadLink({ target, source }: { target: string; source: string }) {
  const { openThread } = useContext(MarkdownLinks);
  const query = useReference(target, source);
  if (query.isPending) return null;
  return <ThreadReferenceLink reference={query.isError ? { status: "unavailable" } : query.data}
    onOpen={async () => {
      const result = await query.refetch();
      if (result.isSuccess && result.data.status !== "unavailable") openThread?.(result.data.threadId);
    }} />;
}
