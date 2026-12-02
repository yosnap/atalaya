import { createFileRoute } from "@tanstack/react-router";
import { handleTikTokCallback } from "@/server/oauth/tiktok-endpoint";
import { getTikTokDeps } from "@/server/oauth/runtime";

const atender = ({ request }: { request: Request }) => handleTikTokCallback(request, getTikTokDeps());

export const Route = createFileRoute("/api/conexiones/tiktok/callback")({
  server: { handlers: { GET: atender, POST: atender, OPTIONS: atender } },
});
