import { defineConfig } from "vite-plus";
import path from "node:path";

// Apart from the tests in vite.config.ts, because these need the Firestore
// emulator of firebase.rules.json: `npm run test:rules:emulator`.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    include: ["firestore-rules/**/*.test.ts"],
    environment: "node",
    // The emulator is slow at first.
    testTimeout: 15000,
    hookTimeout: 30000,
    // Every file clears the one database that they share.
    fileParallelism: false,
  },
});
