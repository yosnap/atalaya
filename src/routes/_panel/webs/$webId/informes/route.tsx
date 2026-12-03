import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_panel/webs/$webId/informes")({
  component: () => <Outlet />,
});
