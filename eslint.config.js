import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Reglas de sintaxis comunes: se comparten para que ningún bloque pise a otro.
const REGLAS_DE_SINTAXIS = [
  {
    selector: "CallExpression[callee.name=/^use(Layout)?Effect$/]",
    message: "No se usa useEffect directo: usa TanStack Query, estado derivado o manejadores de eventos.",
  },
  {
    selector: "CallExpression[callee.object.name='React'][callee.property.name=/^use(Layout)?Effect$/]",
    message: "No se usa useEffect directo: usa TanStack Query, estado derivado o manejadores de eventos.",
  },
];

// La conexión a la base de datos es privada de la capa de acceso (`src/server/db/`).
const MENSAJE_CONEXION = "La conexión a la base de datos es privada de src/server/db/: usa forWorkspace o getWorkspaceData.";
const IMPORTACIONES_PRIVADAS = {
  patterns: [{ group: ["**/db/connection", "**/db/connection.*"], message: MENSAJE_CONEXION }],
  paths: [
    { name: "pg", message: MENSAJE_CONEXION },
    { name: "drizzle-orm/node-postgres", message: MENSAJE_CONEXION },
  ],
};
const IMPORTACION_DINAMICA = {
  selector: "ImportExpression[source.value=/(db\\/connection|^pg$|^drizzle-orm\\/node-postgres)/]",
  message: MENSAJE_CONEXION,
};

export default tseslint.config(
  {
    ignores: [".output/**", "dist/**", ".tanstack/**", ".nitro/**", "coverage/**", "playwright-report/**", "test-results/**", ".claude/**", ".impeccable/**", "src/routeTree.gen.ts"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // En React no se usa useEffect directo: TanStack Query, estado derivado y manejadores.
      "no-restricted-syntax": ["error", ...REGLAS_DE_SINTAXIS, IMPORTACION_DINAMICA],
      "no-restricted-imports": ["error", IMPORTACIONES_PRIVADAS],
      // Diálogos nativos del navegador prohibidos: usar Dialog, AlertDialog o toast.
      "no-restricted-globals": [
        "error",
        { name: "alert", message: "Prohibido alert(): usa toast de sonner." },
        { name: "confirm", message: "Prohibido confirm(): usa AlertDialog." },
        { name: "prompt", message: "Prohibido prompt(): usa Dialog." },
      ],
    },
  },
  {
    // Dentro de la capa de acceso sí se puede importar la conexión y el driver.
    files: ["src/server/db/**/*.ts", "scripts/**/*.ts", "vitest.config.ts"],
    rules: {
      "no-restricted-imports": "off",
      "no-restricted-syntax": ["error", ...REGLAS_DE_SINTAXIS],
    },
  },
);
