import { availableParallelism } from "node:os";

/**
 * How the browser tests run side by side without seeing each other's data.
 *
 * Every Playwright worker has a Firestore project of its own (the emulator
 * keeps projects apart) and a copy of the app that talks to that project.
 * Within a worker, the data is reset before each test (see ./test.ts).
 */
export const WORKERS =
  Number(process.env.E2E_WORKERS) ||
  Math.min(6, Math.max(1, Math.floor(availableParallelism() * 0.75)));

export const projectIdOf = (worker: number) => `demo-fip-hifz-e2e-${worker}`;
export const portOf = (worker: number) => 4173 + worker;

export const PROJECT_ID = projectIdOf(Number(process.env.TEST_PARALLEL_INDEX ?? 0));

export const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";

export const AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
