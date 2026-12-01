import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Inicio,
});

function Inicio() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">Atalaya</h1>
      <p className="mt-2">Panel de seguimiento de webs, SEO, analítica y campañas.</p>
    </main>
  );
}
