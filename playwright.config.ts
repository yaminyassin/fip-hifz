import { defineConfig, devices } from "@playwright/test";
import { WORKERS } from "./e2e/worker";

const testEnv = {
  VITE_FIREBASE_API_KEY: "test-api-key",
  VITE_FIREBASE_AUTH_DOMAIN: "demo-fip-hifz.firebaseapp.com",
  VITE_FIREBASE_STORAGE_BUCKET: "demo-fip-hifz.appspot.com",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
  VITE_FIREBASE_APP_ID: "1:000000000000:web:phase0",
  VITE_FIREBASE_MEASUREMENT_ID: "G-PHASE00000",
  VITE_USE_FIRESTORE_EMULATOR: "true",
  VITE_FIRESTORE_EMULATOR_HOST: "127.0.0.1",
  VITE_FIRESTORE_EMULATOR_PORT: "8080",
};

export default defineConfig({
  testDir: "./e2e",
  // Safe because no two tests share data: see e2e/worker.ts.
  fullyParallel: true,
  workers: WORKERS,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["html"], ["github"]] : "html",
  use: {
    // A trace has the screenshots, the DOM and the network requests in it.
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Never reuse a server that is already running: it could hold an older build.
  webServer: {
    command: "npx vpx e2e/serve.mts",
    wait: { stdout: /ready/ },
    env: testEnv,
  },
});
