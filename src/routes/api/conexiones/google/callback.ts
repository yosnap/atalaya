import { createFileRoute } from "@tanstack/react-router";
import { handleGoogleCallback } from "@/server/oauth/google-endpoint";
import { getGoogleDeps } from "@/server/oauth/runtime";

const atender = ({ request }: { request: Request }) => handleGoogleCallback(request, getGoogleDeps().endpoint);

export const Route = createFileRoute("/api/conexiones/google/callback")({
  server: { handlers: { GET: atender, POST: atender, OPTIONS: atender } },
});
