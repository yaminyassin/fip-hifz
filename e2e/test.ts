import { test as base } from "@playwright/test";
import { seedEmulator } from "../scripts/seed-firestore-emulator.mts";
import { getEmulatorFirestore } from "./firestoreTestClient";
import { EMULATOR_HOST, PROJECT_ID, portOf } from "./worker";

export { expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * `test`, with the worker's own copy of the app and freshly seeded data every
 * time: what a test finds never depends on which tests ran before it.
 */
export const test = base.extend<{ seededData: void }>({
  baseURL: async ({ baseURL: _shared }, provide, { parallelIndex }) => {
    await provide(`http://127.0.0.1:${portOf(parallelIndex)}`);
  },
  seededData: [
    async ({ baseURL: _app }, provide) => {
      await seedEmulator(getEmulatorFirestore(), EMULATOR_HOST, PROJECT_ID);
      await provide();
    },
    { auto: true },
  ],
});
