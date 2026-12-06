import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_panel/webs/$webId/seo/auditoria")({
  component: () => <Outlet />,
});