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
              group: ["**/tests/helpers*", "../tests/helpers*", "../../tests/helpers*"],
              message: "Only tests can import from tests/helpers/.",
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
                "../app/*",
                "../features/*",
                "../import/*",
                "../workers/*",
                "../ai/*",
                "**/app/*",
                "**/features/*",
                "**/import/*",
                "**/workers/*",
                "**/ai/*",
                "next/*",
                "@anthropic-ai/*",
                "@upstash/*",
                "@sentry/*",
                "**/tests/helpers*",
              ],
              message:
                "Engine code is pure and cannot import from app, features, import, workers, ai, framework or service packages.",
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
