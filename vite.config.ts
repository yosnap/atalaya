import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv } from "vite";

// Puerto fijo del proyecto (Web, API REST y MCP). Si está ocupado, se libera el
// proceso que lo usa; nunca se arranca en otro puerto.
const PUERTO_WEB = 3060;

export default defineConfig(({ command, mode }) => {
  // En desarrollo el servidor lee su configuración del fichero de entorno local;
  // en producción la aporta el despliegue. Las variables ya definidas mandan.
  if (command === "serve") {
    const local = loadEnv(mode, process.cwd(), "");
    for (const [clave, valor] of Object.entries(local)) {
      process.env[clave] ??= valor;
    }
  }

  return {
    server: { port: PUERTO_WEB, strictPort: true },
    preview: { port: PUERTO_WEB, strictPort: true },
    resolve: { tsconfigPaths: true },
    plugins: [
      tanstackStart(),
      nitro({ preset: "node-server", plugins: ["./src/server/arranque.ts"] }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
