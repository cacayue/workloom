import { createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { NotFoundView } from "@/components/workbench/not-found-view";
import { WorkbenchShell } from "@/components/workbench/workbench-shell";
import { ProvidersView } from "@/features/providers/providers-view";

import { Threads } from "@/features/thread/Threads";

const root = createRootRoute({ component: WorkbenchShell });
const threadSearch = (search: Record<string, unknown>): { threadId?: string } => ({
  threadId: typeof search.threadId === "string" ? search.threadId : undefined,
});
const home = createRoute({
  path: "/", getParentRoute: () => root, validateSearch: threadSearch,
  beforeLoad: ({ search }) => {
    if (search.threadId) throw redirect({ to: "/threads", search, replace: true });
  },
  component: ProvidersView,
});
const threads = createRoute({
  path: "/threads", getParentRoute: () => root, validateSearch: threadSearch, component: Threads,
});

export const router = createRouter({
  routeTree: root.addChildren([home, threads]),
  defaultNotFoundComponent: NotFoundView,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
