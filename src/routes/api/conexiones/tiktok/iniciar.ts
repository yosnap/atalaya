import { createFileRoute } from "@tanstack/react-router";
import { handleTikTokStart } from "@/server/oauth/tiktok-endpoint";
import { getTikTokDeps } from "@/server/oauth/runtime";

const atender = ({ request }: { request: Request }) => handleTikTokStart(request, getTikTokDeps());

export const Route = createFileRoute("/api/conexiones/tiktok/iniciar")({
  server: { handlers: { GET: atender, POST: atender, OPTIONS: atender } },
});
