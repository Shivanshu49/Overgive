import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/tests/helpers*",
                "../tests/helpers*",
                "../../tests/helpers*",
              ],
              message: "Only tests can import from tests/helpers/.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/features/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/ai/*",
                "../ai/*",
                "../../ai/*",
                "**/ai/*",
                "**/tests/helpers*",
              ],
              message:
                "UI features must not import from server-side src/ai/. Use src/shared/ or src/engine/ instead.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/ai/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/features/*",
                "../features/*",
                "../../features/*",
                "**/features/*",
                "**/tests/helpers*",
              ],
              message:
                "Server src/ai/ modules must not import from UI src/features/. Use src/shared/ or src/engine/ instead.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/engine/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "react", message: "Engine code must be pure and cannot import React." },
            { name: "react-dom", message: "Engine code must be pure and cannot import react-dom." },
            { name: "next", message: "Engine code must be pure and cannot import Next.js." },
            { name: "papaparse", message: "Engine code cannot import CSV parsers." },
          ],
          patterns: [
            {
              group: [
                "@/app/*",
                "@/features/*",
                "@/import/*",
                "@/workers/*",
                "@/ai/*",
                "@/shared/*",
                "../app/*",
                "../features/*",
                "../import/*",
                "../workers/*",
                "../ai/*",
                "../shared/*",
                "**/app/*",
                "**/features/*",
                "**/import/*",
                "**/workers/*",
                "**/ai/*",
                "**/shared/*",
                "next/*",
                "@anthropic-ai/*",
                "@upstash/*",
                "@sentry/*",
                "**/tests/helpers*",
              ],
              message:
                "Engine code is pure and cannot import from app, features, import, workers, ai, shared, framework or service packages.",
            },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        "fetch",
        "window",
        "document",
        "localStorage",
        "sessionStorage",
        "indexedDB",
        "XMLHttpRequest",
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "Math",
          property: "random",
          message: "Engine code must be deterministic and cannot call Math.random().",
        },
        {
          object: "Date",
          property: "now",
          message: "Engine code must be deterministic and cannot read the system clock.",
        },
      ],
    },
  },
]);

export default eslintConfig;
