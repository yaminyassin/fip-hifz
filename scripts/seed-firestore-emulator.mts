#!/usr/bin/env vpx
/**
 * Fixtures for the Firestore emulator:
 *   - `demo-2026`: a complete event with participants in every category, and marks
 *     for the ones that are done.
 *   - `unconfigured-event`: an event without a config, which the app has to refuse.
 *
 * It clears the database first, so it refuses to run without
 * FIRESTORE_EMULATOR_HOST or with a project id that does not start with
 * "demo-".
 */
import { pathToFileURL } from "node:url";
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  Timestamp,
  type Firestore,
  terminate,
} from "firebase/firestore";
import { buildExampleEvaluationConfig } from "../src/evaluation/exampleConfigSeed";
import { validateEvaluationConfig } from "../src/evaluation/configValidation";
import { computeAssignmentHash } from "../src/evaluation/configHelpers";
import { evaluationScoreDocId, juryEvaluationInputsDocId } from "../src/evaluation/documentIds";
import type { QuestionValueMap, AdjustmentValueMap } from "../src/evaluation/scoringEngine";

const EVENT_ID = "demo-2026";
const FIXED_TIMESTAMP = Timestamp.fromDate(new Date("2026-01-01T00:00:00.000Z"));

async function buildFixtureWrites(
  firestore: Firestore
): Promise<Array<[ReturnType<typeof doc>, Record<string, unknown>]>> {
  const eventPath = (...segments: string[]) => doc(firestore, "events", EVENT_ID, ...segments);

  const writes: Array<[ReturnType<typeof doc>, Record<string, unknown>]> = [];

  const config = await buildExampleEvaluationConfig(FIXED_TIMESTAMP);
  const validation = validateEvaluationConfig(config);
  if (!validation.ok) {
    throw new Error(
      `Refusing to seed: example config failed validation: ${validation.errors.join("; ")}`
    );
  }

  const configPath = `events/${EVENT_ID}/app_config/evaluation`;

  writes.push([
    doc(firestore, "events", EVENT_ID),
    {
      name: "Demo 2026",
      description: "Greenfield per-event evaluation trial fixture",
      status: "active",
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
      evaluation: {
        schemaVersion: 2,
        mode: config.algorithmVersion,
        configVersion: config.configVersion,
        configPath,
        contentHash: config.contentHash,
        scoringFingerprint: config.scoringFingerprint,
        provisionedBy: "offline-admin-sdk",
        provisionedAt: FIXED_TIMESTAMP,
      },
    },
  ]);

  writes.push([eventPath("app_config", "evaluation"), { ...config }]);
  writes.push([
    eventPath("app_config", "auth_settings"),
    { eventPassword: "demo", createdAt: FIXED_TIMESTAMP },
  ]);

  // No evaluation descriptor: the app has to refuse this one visibly.
  writes.push([
    doc(firestore, "events", "unconfigured-event"),
    {
      name: "Unconfigured Event",
      description: "Fixture: no evaluation descriptor stamped",
      status: "active",
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ]);

  writes.push([
    eventPath("app_config", "previous_questions"),
    {
      previous_questions: [],
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ]);

  const baseParticipant = {
    country: "Demoland",
    flag: "🏳️",
    parentsName: "Fixture Parent",
    phoneNum: "+000000000",
    email: "fixture@example.com",
    photo: "",
  };

  // participant-active: CAT_A, isActive, no scores yet (jury flow starts here).
  writes.push([
    eventPath("participants", "participant-active"),
    {
      ...baseParticipant,
      name: "Ahmad Al-Hafiz",
      age: 14,
      category: "CAT_A",
      school: "Demo Quran School",
      scheduled: "1",
      isDone: false,
      isActive: true,
      assignedQuestions: [27, 76],
      activeQuestion: 27,
    },
  ]);

  writes.push([
    eventPath("participants", "participant-inactive"),
    {
      ...baseParticipant,
      name: "Bilal Rahman",
      age: 15,
      category: "CAT_B",
      school: "Demo Institute",
      scheduled: "2",
      isDone: false,
      isActive: false,
      assignedQuestions: [69, 202, 335],
      activeQuestion: 69,
    },
  ]);

  // participant-ranking-done: CAT_A, isDone true, one complete jury
  // evaluation (jury-one) exercising weights + the additive presentation
  // bonus + the additive overall_bonus adjustment. Hand-computed expected
  // final score:
  //   Q1 (page 27): hifdh impact = 1*3 + 1*2 = 5 (cap 50) -> 5
  //                 tajweed impact = 0 (cap 30) -> 0
  //                 presentation impact = 2*1 = 2 (cap 5, add) -> +2
  //                 score = 100 - 5 - 0 + 2 = 97
  //   Q2 (page 76): all zero -> score = 100
  //   juryBase = (97 + 100) / 2 = 98.5
  //   overall_bonus: bonus=2 * weight 1 = 2 (cap 5, add) -> +2
  //   juryFinal = clamp(98.5 + 2, 0, 110) = 100.5
  //   finalScore (single jury) = round2(100.5) = 100.5
  writes.push([
    eventPath("participants", "participant-ranking-done"),
    {
      ...baseParticipant,
      name: "Zainab Haddad",
      age: 17,
      category: "CAT_A",
      school: "Demo Quran School",
      scheduled: "1",
      isDone: true,
      isActive: false,
      assignedQuestions: [27, 76],
      activeQuestion: 76,
    },
  ]);

  const rankingDoneQ1Values: QuestionValueMap = {
    hifdh: { judge_correction: 1, self_correction: 1, stuck: 0 },
    tajweed: { major: 0, minor: 0 },
    presentation: { fluency: 2 },
  };
  const rankingDoneQ2Values: QuestionValueMap = {
    hifdh: { judge_correction: 0, self_correction: 0, stuck: 0 },
    tajweed: { major: 0, minor: 0 },
    presentation: { fluency: 0 },
  };
  const rankingDoneAdjustmentValues: AdjustmentValueMap = {
    overall_bonus: { bonus: 2 },
  };

  const rankingDoneAssignmentHash = await computeAssignmentHash(
    "participant-ranking-done",
    "CAT_A",
    [27, 76]
  );

  writes.push([
    eventPath("evaluationScores", await evaluationScoreDocId("participant-ranking-done", "jury-one", 1)),
    {
      schemaVersion: 2,
      participantId: "participant-ranking-done",
      juryId: "jury-one",
      questionNumber: 1,
      pageNumber: 27,
      categoryId: "CAT_A",
      configVersion: config.configVersion,
      scoringFingerprint: config.scoringFingerprint,
      algorithmVersion: config.algorithmVersion,
      assignmentHash: rankingDoneAssignmentHash,
      values: rankingDoneQ1Values,
      source: { kind: "nativeV2" },
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ]);

  writes.push([
    eventPath("evaluationScores", await evaluationScoreDocId("participant-ranking-done", "jury-one", 2)),
    {
      schemaVersion: 2,
      participantId: "participant-ranking-done",
      juryId: "jury-one",
      questionNumber: 2,
      pageNumber: 76,
      categoryId: "CAT_A",
      configVersion: config.configVersion,
      scoringFingerprint: config.scoringFingerprint,
      algorithmVersion: config.algorithmVersion,
      assignmentHash: rankingDoneAssignmentHash,
      values: rankingDoneQ2Values,
      source: { kind: "nativeV2" },
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ]);

  writes.push([
    eventPath("juryEvaluationInputs", await juryEvaluationInputsDocId("participant-ranking-done", "jury-one")),
    {
      schemaVersion: 2,
      participantId: "participant-ranking-done",
      juryId: "jury-one",
      categoryId: "CAT_A",
      configVersion: config.configVersion,
      scoringFingerprint: config.scoringFingerprint,
      algorithmVersion: config.algorithmVersion,
      assignmentHash: rankingDoneAssignmentHash,
      values: rankingDoneAdjustmentValues,
      source: { kind: "nativeV2" },
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ]);

  // participant-done: CAT_M, isDone true, perfect score from jury-one (no
  // adjustment doc -> defaults to zero bonus) -> finalScore = 100.00.
  writes.push([
    eventPath("participants", "participant-done"),
    {
      ...baseParticipant,
      name: "Yusuf Karim",
      age: 16,
      category: "CAT_M",
      school: "Demo Hifz Academy",
      scheduled: "3",
      isDone: true,
      isActive: false,
      assignedQuestions: [585, 592],
      activeQuestion: 592,
    },
  ]);

  const perfectValues: QuestionValueMap = {
    hifdh: { judge_correction: 0, self_correction: 0, stuck: 0 },
    tajweed: { major: 0, minor: 0 },
    presentation: { fluency: 0 },
  };
  const doneAssignmentHash = await computeAssignmentHash("participant-done", "CAT_M", [585, 592]);

  for (const [questionNumber, pageNumber] of [
    [1, 585],
    [2, 592],
  ] as const) {
    writes.push([
      eventPath("evaluationScores", await evaluationScoreDocId("participant-done", "jury-one", questionNumber)),
      {
        schemaVersion: 2,
        participantId: "participant-done",
        juryId: "jury-one",
        questionNumber,
        pageNumber,
        categoryId: "CAT_M",
        configVersion: config.configVersion,
        scoringFingerprint: config.scoringFingerprint,
        algorithmVersion: config.algorithmVersion,
        assignmentHash: doneAssignmentHash,
        values: perfectValues,
        source: { kind: "nativeV2" },
        createdAt: FIXED_TIMESTAMP,
        updatedAt: FIXED_TIMESTAMP,
      },
    ]);
  }

  writes.push([
    eventPath("jury", "jury-one"),
    {
      id: "jury-one",
      name: "Judge One",
      currentQuestion: 1,
      hasFinishedEvaluating: false,
      isActive: false,
    },
  ]);

  writes.push([
    eventPath("jury", "jury-two"),
    {
      id: "jury-two",
      name: "Judge Two",
      currentQuestion: 1,
      hasFinishedEvaluating: true,
      isActive: true,
    },
  ]);

  // The juror of juryEvaluation.spec.ts: active and not finished.
  writes.push([
    eventPath("jury", "jury-three"),
    {
      id: "jury-three",
      name: "Judge Three",
      currentQuestion: 1,
      hasFinishedEvaluating: false,
      isActive: true,
    },
  ]);

  return writes;
}

/**
 * Empties one emulator project and writes the fixtures; returns the number of
 * documents. The browser tests call this before every test.
 */
export async function seedEmulator(
  firestore: Firestore,
  emulatorHost: string,
  projectId: string
): Promise<number> {
  if (!projectId.startsWith("demo-")) {
    throw new Error(
      `Refusing to seed: project ID "${projectId}" does not start with "demo-". ` +
        "This script must only run against a demo (emulator-only) project."
    );
  }
  const response = await fetch(
    `http://${emulatorHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  if (!response.ok) {
    throw new Error(
      `Failed to clear emulator database: ${response.status} ${response.statusText}`
    );
  }
  const writes = await buildFixtureWrites(firestore);
  await Promise.all(writes.map(([ref, data]) => setDoc(ref, data)));
  return writes.length;
}

async function main(): Promise<void> {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID ?? "demo-fip-hifz";
  if (!emulatorHost) {
    throw new Error(
      "Refusing to seed: FIRESTORE_EMULATOR_HOST is not set. " +
        "This script must only run against the Firestore emulator."
    );
  }
  const [host, port = "8080"] = emulatorHost.split(":");
  const firestore = getFirestore(initializeApp({ apiKey: "test-api-key", projectId }));
  connectFirestoreEmulator(firestore, host, Number(port));

  const count = await seedEmulator(firestore, emulatorHost, projectId);
  console.log(`Seeded "${projectId}": event "${EVENT_ID}" (and "unconfigured-event"), ${count} documents.`);

  // Otherwise the open connection keeps the process alive for another minute.
  await terminate(firestore);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("Seed script failed:", error);
    process.exit(1);
  });
}
