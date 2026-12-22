#!/usr/bin/env vpx
/**
 * Serves one copy of the app per Playwright worker, all from this process, and
 * prints "ready" once every copy answers. Each copy talks to its worker's own
 * Firestore project (see ./worker.ts).
 *
 * It serves the production build: that is what gets deployed, and it loads
 * faster than the unbundled dev server. E2E_DEV=1 serves the dev server instead
 * (React's StrictMode checks, readable stack traces).
 */
import { build, createServer, preview, type InlineConfig } from "vite";
import { WORKERS, portOf, projectIdOf } from "./worker";

// Playwright holds the other end of stdin. When it is killed it cannot stop this
// process, which would then keep the ports from the next run.
process.stdin.on("end", () => process.exit()).resume();

await Promise.all(
  Array.from({ length: WORKERS }, async (_, worker) => {
    const outDir = `node_modules/.cache/e2e/${worker}`;
    const address = { host: "127.0.0.1", port: portOf(worker), strictPort: true };
    const config: InlineConfig = {
      logLevel: "error",
      define: {
        "import.meta.env.VITE_FIREBASE_PROJECT_ID": JSON.stringify(projectIdOf(worker)),
      },
      build: { outDir, emptyOutDir: true },
    };
    if (process.env.E2E_DEV) {
      const server = await createServer({
        ...config,
        // Two dev servers cannot share one cache.
        cacheDir: `node_modules/.cache/e2e/${worker}-dev`,
        server: { ...address, hmr: false },
      });
      await server.listen();
      await server.warmupRequest("/src/main.tsx");
    } else {
      await build(config);
      await preview({ ...config, preview: address });
    }
  })
);

console.log("ready");
