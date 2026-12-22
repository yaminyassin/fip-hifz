import path from "node:path";
import { defineConfig, lazyPlugins } from "vite-plus";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

const GENERATED_FILES = ["src/routeTree.gen.ts"];

// https://viteplus.dev/config/
//
// The rules tests have a config of their own, vitest.rules.config.ts, because
// they need a Firestore emulator.
export default defineConfig(({ command }) => ({
  // The router plugin must come before the React plugin, which also runs the
  // React Compiler (Oxc's Rust port): it memoizes components and hooks at build
  // time.
  //
  // The compiler leaves any component it cannot handle unoptimized without
  // saying so. A production build fails instead, so that is always noticed.
  plugins: lazyPlugins(() => [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react({ compiler: { panicThreshold: command === "build" ? "all_errors" : "none" } }),
    tailwindcss(),
  ]),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      // A regex engine that Firestore only uses for pipeline queries. The app has
      // none, and it is a third of the Firebase download.
      re2js: path.resolve(import.meta.dirname, "./src/lib/re2jsStub.ts"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Libraries in chunks of their own stay cached when only the app
        // changes.
        codeSplitting: {
          groups: [
            { name: "firebase", test: /node_modules\/@?firebase\/(?!analytics|installations)/ },
            { name: "react", test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: "tanstack", test: /node_modules\/@tanstack\// },
            { name: "i18n", test: /node_modules\/(i18next|react-i18next)/ },
          ],
        },
      },
    },
  },
  run: {
    tasks: {
      // `npm run validate`: every check, at the same time. Nothing is cached, so
      // a pass always means that everything has really just run.
      "validate:all": {
        command: "echo All checks passed",
        dependsOn: ["check", "test:unit", "test:rules:emulator", "test:e2e:emulator"],
        cache: false,
      },
    },
  },
  test: {
    // "node" has no DOM, so logic that reaches for one fails; "dom" is for
    // components.
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["src/**/*.test.ts", "scripts/**/*.test.mts"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          include: ["src/**/*.test.tsx"],
        },
      },
    ],
  },
  lint: {
    plugins: ["oxc", "typescript", "unicorn", "react"],
    jsPlugins: [
      "@tanstack/eslint-plugin-router",
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
    ],
    categories: { correctness: "error" },
    ignorePatterns: ["dist", ".claude", "playwright-report", "test-results", ...GENERATED_FILES],
    options: { typeAware: true, typeCheck: true },
    rules: {
      "@tanstack/router/create-route-property-order": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-explicit-any": "error",
      // `const { [id]: _removed, ...rest } = x; void _removed;` is this
      // codebase's idiom for dropping a key without tripping noUnusedLocals.
      "typescript/no-meaningless-void-operator": "off",
      "react/rules-of-hooks": "error",
      "react/exhaustive-deps": "error",
      "react/only-export-components": [
        "error",
        {
          allowConstantExport: true,
          // A context's hook lives next to its provider.
          allowExportNames: ["useAuth", "useEvent"],
        },
      ],
    },
    overrides: [
      {
        // Route files export a `Route`, which the router plugin hot-reloads
        // itself; shadcn/ui files export their variants next to the component.
        files: ["src/routes/**", "src/components/shadcn/**"],
        rules: { "react/only-export-components": "off" },
      },
    ],
  },
  // Formatting is configured but not enforced by `vp check`: this codebase
  // has never had a formatter, so turning it on means a repo-wide reformat.
  // To adopt it, run `vp fmt` once and delete this `check` block.
  check: { fmt: false },
  fmt: { ignorePatterns: GENERATED_FILES },
}));
