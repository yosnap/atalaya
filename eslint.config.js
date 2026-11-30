import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [".output/**", "dist/**", ".tanstack/**", ".nitro/**", "coverage/**", "playwright-report/**", "test-results/**", "src/routeTree.gen.ts"],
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
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name=/^use(Layout)?Effect$/]",
          message: "No se usa useEffect directo: usa TanStack Query, estado derivado o manejadores de eventos.",
        },
        {
          selector: "CallExpression[callee.object.name='React'][callee.property.name=/^use(Layout)?Effect$/]",
          message: "No se usa useEffect directo: usa TanStack Query, estado derivado o manejadores de eventos.",
        },
      ],
      // Diálogos nativos del navegador prohibidos: usar Dialog, AlertDialog o toast.
      "no-restricted-globals": [
        "error",
        { name: "alert", message: "Prohibido alert(): usa toast de sonner." },
        { name: "confirm", message: "Prohibido confirm(): usa AlertDialog." },
        { name: "prompt", message: "Prohibido prompt(): usa Dialog." },
      ],
    },
  },
);
