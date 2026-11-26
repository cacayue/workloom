import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { NotFoundView } from "@/components/workbench/not-found-view";
import { WorkbenchShell } from "@/components/workbench/workbench-shell";
import { ProvidersView } from "@/features/providers/providers-view";

const root = createRootRoute({ component: WorkbenchShell });
const home = createRoute({ path: "/", getParentRoute: () => root, component: ProvidersView });

export const router = createRouter({
  routeTree: root.addChildren([home]),
  defaultNotFoundComponent: NotFoundView,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
