import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { router } from "@/router";
import { NotFoundView } from "@/components/workbench/not-found-view";

export function StoryWorkspace({ path = "/", draftId }: { path?: string; draftId?: string }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const [memory] = useState(() => {
    const history = createMemoryHistory({ initialEntries: [path] });
    if (draftId) history.replace(path, { draftId });
    return createRouter({ routeTree: router.routeTree, defaultNotFoundComponent: NotFoundView,
      history });
  });
  return <QueryClientProvider client={client}><TooltipProvider><RouterProvider router={memory} /></TooltipProvider></QueryClientProvider>;
}
