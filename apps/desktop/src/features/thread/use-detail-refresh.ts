import { useEffect, useEffectEvent } from "react";

// Both readers refresh the head on revision changes. Paging stays local to each reader.
export function useDetailRefresh(revision: string | number | undefined, trigger: unknown,
  read: (signal: AbortSignal) => Promise<void>) {
  const refresh = useEffectEvent(read);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void refresh(controller.signal);
    });
    return () => controller.abort();
  }, [trigger, revision]);
}
