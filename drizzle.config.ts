import { defineConfig } from "drizzle-kit";

// `drizzle-kit generate` solo lee el esquema y no abre ninguna conexión. Las migraciones
// se aplican con `bun run db:migrate`, nunca con `push`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
});
