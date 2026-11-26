import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import App from "./App";
import { WorkbenchShell } from "./components/workbench/workbench-shell";
const root = createRootRoute({ component: WorkbenchShell });
const home = createRoute({ path: "/", getParentRoute: () => root, component: App });
export const router = createRouter({ routeTree: root.addChildren([home]) });
declare module "@tanstack/react-router" {
  interface Register { router: typeof router }
}
