import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RoutePending } from "@/components/ui/route-pending";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const basepath = import.meta.env.BASE_URL.replace(/\/$/, "");
  const router = createRouter({
    routeTree,
    ...(basepath ? { basepath } : {}),
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Every route gets the Theme A pending skeleton (a route may still
    // override with its own pendingComponent). 250ms delay + 300ms minimum
    // keeps fast navigations flash-free while slow chunks never go blank;
    // the top progress bar covers the gap before the skeleton appears.
    defaultPendingComponent: RoutePending,
    defaultPendingMs: 250,
    defaultPendingMinMs: 300,
  });

  return router;
};
