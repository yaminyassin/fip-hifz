import { test, expect } from "./test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { canonicalStringify, sha256Hex } from "../src/evaluation/configHash";
import { evaluationScoreDocId, juryEvaluationInputsDocId } from "../src/evaluation/documentIds";
import { loadEvaluationConfig } from "../src/evaluation/eventDescriptor";
import { SCORING_FINGERPRINT_FIELDS } from "../src/evaluation/types";
import type { EventEvaluationConfigV2 } from "../src/evaluation/types";
import { getEmulatorFirestore } from "./firestoreTestClient";
import { EMULATOR_HOST, PROJECT_ID } from "./worker";

const EVENT_ID = "demo-2026";
const REPOSITORY_ROOT = fileURLToPath(new URL("..", import.meta.url));

/**
 * The fingerprint as it was before labels and assets were left out of it: the
 * raw scoring fields.
 */
async function legacyScoringFingerprint(
  config: EventEvaluationConfigV2
): Promise<string> {
  const input = Object.fromEntries(
    SCORING_FINGERPRINT_FIELDS.map((field) => [field, config[field]])
  );
  return sha256Hex(canonicalStringify(input));
}

interface CliResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

async function runRestampCli(apply: boolean): Promise<CliResult> {
  const args = [
    "vpx",
    "scripts/restamp-configs.mts",
    "--event",
    EVENT_ID,
    "--project",
    PROJECT_ID,
    ...(apply ? ["--apply"] : []),
  ];
  return new Promise((resolve) => {
    const child = spawn("npx", args, {
      cwd: REPOSITORY_ROOT,
      env: {
        ...process.env,
        FIRESTORE_EMULATOR_HOST: EMULATOR_HOST,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
    child.on("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
  });
}

async function readConfig(): Promise<EventEvaluationConfigV2> {
  const firestore = getEmulatorFirestore();
  const snapshot = await getDoc(
    doc(firestore, "events", EVENT_ID, "app_config", "evaluation")
  );
  return snapshot.data() as EventEvaluationConfigV2;
}

async function loadThroughRealLoader() {
  const firestore = getEmulatorFirestore();
  const eventSnapshot = await getDoc(doc(firestore, "events", EVENT_ID));
  return loadEvaluationConfig(EVENT_ID, {
    getEventDocument: async () => eventSnapshot.data(),
    getConfigDocument: async (path) => {
      const parts = path.split("/");
      const snapshot = await getDoc(
        doc(firestore, parts[0], parts[1], parts[2], parts[3])
      );
      return snapshot.exists() ? snapshot.data() : undefined;
    },
  });
}

test("restamp-configs repairs an event stamped under the old fingerprint algorithm, including its scores", async () => {
  const firestore = getEmulatorFirestore();
  const original = await readConfig();

  const legacyFingerprint = await legacyScoringFingerprint(original);
  expect(
    legacyFingerprint,
    "the two algorithms must actually differ, or this test proves nothing"
  ).not.toBe(original.scoringFingerprint);

  const legacyConfigNoHash = {
    ...original,
    scoringFingerprint: legacyFingerprint,
  };
  // contentHash covers scoringFingerprint, so it moves too.
  const legacyContentHash = await sha256Hex(
    canonicalStringify({
      schemaVersion: legacyConfigNoHash.schemaVersion,
      configVersion: legacyConfigNoHash.configVersion,
      scoringFingerprint: legacyFingerprint,
      algorithmVersion: legacyConfigNoHash.algorithmVersion,
      scoring: legacyConfigNoHash.scoring,
      categories: legacyConfigNoHash.categories,
      questionTypes: legacyConfigNoHash.questionTypes,
      overrideRules: legacyConfigNoHash.overrideRules,
      participantAdjustments: legacyConfigNoHash.participantAdjustments,
    })
  );

  await setDoc(doc(firestore, "events", EVENT_ID, "app_config", "evaluation"), {
    ...legacyConfigNoHash,
    contentHash: legacyContentHash,
  });
  await updateDoc(doc(firestore, "events", EVENT_ID), {
    "evaluation.contentHash": legacyContentHash,
    "evaluation.scoringFingerprint": legacyFingerprint,
  });

  // As on a real deployment, the scores carry the old fingerprint too.
  const scoreIds = [
    await evaluationScoreDocId("participant-done", "jury-one", 1),
    await evaluationScoreDocId("participant-done", "jury-one", 2),
    await evaluationScoreDocId("participant-ranking-done", "jury-one", 1),
    await evaluationScoreDocId("participant-ranking-done", "jury-one", 2),
  ];
  for (const id of scoreIds) {
    await updateDoc(
      doc(firestore, "events", EVENT_ID, "evaluationScores", id),
      { scoringFingerprint: legacyFingerprint }
    );
  }
  await updateDoc(
    doc(
      firestore,
      "events",
      EVENT_ID,
      "juryEvaluationInputs",
      await juryEvaluationInputsDocId("participant-ranking-done", "jury-one")
    ),
    { scoringFingerprint: legacyFingerprint }
  );

  const broken = await loadThroughRealLoader();
  expect(
    broken.status,
    "an event stamped under the old algorithm must fail closed"
  ).toBe("failClosed");

  const dryRun = await runRestampCli(false);
  expect(dryRun.exitCode).toBe(0);
  expect(dryRun.stdout).toContain("NEEDS RE-STAMP");
  expect(dryRun.stdout).toContain("score documents to migrate: 4");
  expect(dryRun.stdout).toContain("adjustments: 1");
  expect(dryRun.stdout).toContain("Re-run with --apply");

  const afterDryRun = await readConfig();
  expect(
    afterDryRun.scoringFingerprint,
    "a dry run must not write"
  ).toBe(legacyFingerprint);

  const applied = await runRestampCli(true);
  expect(applied.exitCode).toBe(0);
  expect(applied.stdout).toContain("re-stamped and verified");

  const repaired = await readConfig();
  expect(repaired.scoringFingerprint).toBe(original.scoringFingerprint);
  expect(repaired.contentHash).toBe(original.contentHash);
  // When the event was provisioned must not change.
  expect(repaired.provisionedAt).toEqual(original.provisionedAt);

  const loaded = await loadThroughRealLoader();
  expect(loaded.status).toBe("ready");

  // With the old fingerprint the scores would drop out of the ranking.
  for (const id of scoreIds) {
    const snapshot = await getDoc(
      doc(firestore, "events", EVENT_ID, "evaluationScores", id)
    );
    expect(snapshot.data()?.scoringFingerprint).toBe(original.scoringFingerprint);
  }

  const second = await runRestampCli(false);
  expect(second.stdout).toContain("already stamped under the current algorithm");
  expect(second.stdout).toContain("Nothing to do.");
});

test("restamp-configs only touches documents carrying the config's own previous fingerprint", async () => {
  const firestore = getEmulatorFirestore();
  const original = await readConfig();
  const legacyFingerprint = await legacyScoringFingerprint(original);

  // Only the config goes back to the old fingerprint. Its scores then carry one
  // that the script is not migrating from, like the scores of an unrelated
  // revision, and must be left alone.
  await updateDoc(doc(firestore, "events", EVENT_ID, "app_config", "evaluation"), {
    scoringFingerprint: legacyFingerprint,
  });

  const before = await getDoc(
    doc(firestore, "events", EVENT_ID, "evaluationScores", await evaluationScoreDocId("participant-done", "jury-one", 1))
  );
  expect(before.data()?.scoringFingerprint).toBe(original.scoringFingerprint);

  const dryRun = await runRestampCli(false);
  expect(dryRun.exitCode).toBe(0);
  expect(dryRun.stdout).toContain("NEEDS RE-STAMP");
  expect(
    dryRun.stdout,
    "no document carries the config's stored fingerprint, so none should migrate"
  ).toContain("score documents to migrate: 0");
  const leftAlone = Number(
    /left alone \(stale from a real revision\): (\d+)/.exec(dryRun.stdout)?.[1] ?? "0"
  );
  expect(leftAlone).toBeGreaterThan(0);

  await runRestampCli(true);

  const after = await getDoc(
    doc(firestore, "events", EVENT_ID, "evaluationScores", await evaluationScoreDocId("participant-done", "jury-one", 1))
  );
  expect(after.data()?.scoringFingerprint).toBe(original.scoringFingerprint);
});
