import { createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { NotFoundView } from "@/components/workbench/not-found-view";
import { WorkbenchShell } from "@/components/workbench/workbench-shell";

const root = createRootRoute();
const threadSearch = (search: Record<string, unknown>): { threadId?: string; runId?: string; inputId?: string } =>
  typeof search.threadId === "string" && /\S/.test(search.threadId) ? {
    threadId: search.threadId,
    ...(typeof search.runId === "string" && /\S/.test(search.runId) && { runId: search.runId }),
    ...(typeof search.inputId === "string" && /\S/.test(search.inputId) && { inputId: search.inputId }),
  } : {};
const home = createRoute({
  path: "/", getParentRoute: () => root, validateSearch: threadSearch, component: WorkbenchShell,
});
const threads = createRoute({
  path: "/threads", getParentRoute: () => root, validateSearch: threadSearch,
  beforeLoad: ({ search }) => { throw redirect({ to: "/", search, replace: true }); },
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
