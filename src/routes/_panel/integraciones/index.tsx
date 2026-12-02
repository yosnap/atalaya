import { createFileRoute, redirect } from "@tanstack/react-router";

/** Hoy solo hay una integración: la raíz lleva a CRMDev. */
export const Route = createFileRoute("/_panel/integraciones/")({
  beforeLoad: () => {
    throw redirect({ to: "/integraciones/crmdev" });
  },
});
