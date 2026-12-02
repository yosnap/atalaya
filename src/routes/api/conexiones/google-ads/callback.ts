import { createFileRoute } from "@tanstack/react-router";
import { handleGoogleAdsCallback } from "@/server/oauth/google-endpoint";
import { getGoogleDeps } from "@/server/oauth/runtime";

const atender = ({ request }: { request: Request }) => handleGoogleAdsCallback(request, getGoogleDeps().endpoint);

export const Route = createFileRoute("/api/conexiones/google-ads/callback")({
  server: { handlers: { GET: atender, POST: atender, OPTIONS: atender } },
});
