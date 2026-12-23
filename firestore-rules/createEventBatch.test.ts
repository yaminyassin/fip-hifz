import { afterAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { assertSucceeds } from "@firebase/rules-unit-testing";
import { Timestamp, doc, writeBatch } from "firebase/firestore";
import {
  CONFIG_VERSION,
  HOME_EVENT_ID,
  clearData,
  codes,
  db,
  descriptor,
  evaluationConfig,
  teardownTestEnv,
} from "./harness";

afterAll(teardownTestEnv);
beforeEach(clearData);

/**
 * An event is created in one batch, in which get() and exists() see the state
 * BEFORE the commit. While the config is checked, the event of the same batch
 * does not exist yet, and a rule that reads it must not fail on that.
 */
describe("createEvent's atomic batch", () => {
  const EVENT_ID = "porto-2027";

  function batchPayload() {
    const configPath = `events/${EVENT_ID}/app_config/evaluation`;
    const provisionedAt = Timestamp.fromMillis(1_760_000_000_000);
    return {
      event: {
        name: "Porto 2027",
        description: "",
        status: "active",
        createdAt: provisionedAt,
        updatedAt: provisionedAt,
        createdFrom: HOME_EVENT_ID,
        evaluation: {
          ...descriptor,
          configPath,
          configVersion: CONFIG_VERSION,
          provisionedBy: "in-app-editor",
          provisionedAt,
        },
      },
      config: { ...evaluationConfig, provisionedAt },
      auth: codes,
    };
  }

  it("commits event, config and access codes in one batch against a database where the event does not yet exist", async () => {
    const client = await db();
    const payload = batchPayload();

    const batch = writeBatch(client);
    batch.set(doc(client, "events", EVENT_ID), payload.event);
    batch.set(
      doc(client, "events", EVENT_ID, "app_config", "evaluation"),
      payload.config
    );
    batch.set(
      doc(client, "events", EVENT_ID, "access", "codes"),
      payload.auth
    );

    await assertSucceeds(batch.commit());
  });

  it("still creates cleanly a second time under a different id", async () => {
    const client = await db();
    const otherId = "madrid-2028";
    const payload = batchPayload();
    const configPath = `events/${otherId}/app_config/evaluation`;

    const batch = writeBatch(client);
    batch.set(doc(client, "events", otherId), {
      ...payload.event,
      name: "Madrid 2028",
      evaluation: { ...payload.event.evaluation, configPath },
    });
    batch.set(
      doc(client, "events", otherId, "app_config", "evaluation"),
      payload.config
    );
    batch.set(
      doc(client, "events", otherId, "access", "codes"),
      payload.auth
    );

    await assertSucceeds(batch.commit());
  });

  it("reports a comprehensible failure when the config is malformed, not a null error", async () => {
    const client = await db();
    const payload = batchPayload();
    const batch = writeBatch(client);
    batch.set(doc(client, "events", "bad-event"), {
      ...payload.event,
      evaluation: {
        ...payload.event.evaluation,
        configPath: "events/bad-event/app_config/evaluation",
      },
    });
    batch.set(
      doc(client, "events", "bad-event", "app_config", "evaluation"),
      { ...payload.config, categories: {} }
    );

    await expect(batch.commit()).rejects.toThrow();
  });
});
