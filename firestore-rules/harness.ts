import { readFileSync } from "node:fs";
import path from "node:path";
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { Timestamp, doc, setDoc, type Firestore } from "firebase/firestore";

/**
 * These tests have an emulator of their own on port 8085 (firebase.rules.json);
 * 8080 is the browser tests' and 8082 the one of journey-up.sh.
 *
 * `db()` is an organiser, `jurorDb()` a juror of the same event and
 * `strangerDb()` somebody who never entered a code.
 */

const PROJECT_ID = "demo-fip-hifz-rules";

/**
 * Point RULES_FILE at a permissive ruleset to see that these tests can fail:
 *
 *   RULES_FILE=firestore-rules/allow-all.fixture.rules npm run test:rules
 */
const RULES_PATH = path.resolve(
  import.meta.dirname,
  "..",
  process.env.RULES_FILE ?? "firestore.rules"
);

let cached: RulesTestEnvironment | null = null;

export async function getTestEnv(): Promise<RulesTestEnvironment> {
  if (cached) return cached;
  cached = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: "127.0.0.1",
      port: 8085,
      rules: readFileSync(RULES_PATH, "utf8"),
    },
  });
  return cached;
}

export async function teardownTestEnv(): Promise<void> {
  if (!cached) return;
  await cached.cleanup();
  cached = null;
}

async function clientOf(uid: string): Promise<Firestore> {
  const env = await getTestEnv();
  return env.authenticatedContext(uid).firestore() as unknown as Firestore;
}

export const ORGANISER_UID = "organiser-tab";
export const JUROR_UID = "juror-tab";
export const STRANGER_UID = "stranger-tab";

export const db = () => clientOf(ORGANISER_UID);
export const jurorDb = () => clientOf(JUROR_UID);
export const strangerDb = () => clientOf(STRANGER_UID);

export async function signedOutDb(): Promise<Firestore> {
  const env = await getTestEnv();
  return env.unauthenticatedContext().firestore() as unknown as Firestore;
}

export async function seed(
  fn: (db: Firestore) => Promise<void>
): Promise<void> {
  const env = await getTestEnv();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await fn(ctx.firestore() as unknown as Firestore);
  });
}

export async function clearData(): Promise<void> {
  const env = await getTestEnv();
  await env.clearFirestore();
  await seedAccess(HOME_EVENT_ID);
}

/** An event that the organiser is logged in to, to create other events from. */
export const HOME_EVENT_ID = "home-event";

export const codes = { organiserCode: "organisercode1", jurorCode: "jurorcode1234" };

export async function seedAccess(eventId: string): Promise<void> {
  await seed(async (d) => {
    const inEvent = (...path: string[]) => doc(d, "events", eventId, ...path);
    await setDoc(inEvent("access", "codes"), codes);
    await setDoc(inEvent("members", ORGANISER_UID), {
      role: "organiser",
      code: codes.organiserCode,
    });
    await setDoc(inEvent("members", JUROR_UID), { role: "juror", code: codes.jurorCode });
  });
}

export const EVENT_ID = "rules-test-event";

export const CONFIG_VERSION = "rules-test-config-v1";
export const CONTENT_HASH = "a".repeat(64);
export const SCORING_FINGERPRINT = "b".repeat(64);

export const descriptor = {
  schemaVersion: 2,
  mode: "jury-first-v2",
  configVersion: CONFIG_VERSION,
  configPath: `events/${EVENT_ID}/app_config/evaluation`,
  contentHash: CONTENT_HASH,
  scoringFingerprint: SCORING_FINGERPRINT,
  provisionedBy: "in-app-editor",
  provisionedAt: Timestamp.fromMillis(1_760_000_000_000),
};

export const eventDoc = {
  name: "Rules Test Event",
  status: "active",
  description: "fixture",
  createdAt: Timestamp.fromMillis(1_760_000_000_000),
  evaluation: descriptor,
  createdFrom: HOME_EVENT_ID,
};

export const evaluationConfig = {
  schemaVersion: 2,
  configVersion: CONFIG_VERSION,
  algorithmVersion: "jury-first-v2",
  contentHash: CONTENT_HASH,
  scoringFingerprint: SCORING_FINGERPRINT,
  provisionedAt: Timestamp.fromMillis(1_760_000_000_000),
  scoring: {
    baseScorePerQuestion: 100,
    questionBounds: { min: 0, max: 105 },
    finalBounds: { min: 0, max: 110 },
    rounding: "ecmascript-math-round",
    outputDecimals: 2,
    missingQuestionPolicy: "incompleteEvaluation",
  },
  categories: {
    CAT_A: {
      id: "CAT_A",
      label: { default: "CAT_A" },
      order: 1,
      questionCount: 2,
      questionSlots: [
        { questionNumber: 1, pageRange: { startPage: 3, endPage: 51 } },
        { questionNumber: 2, pageRange: { startPage: 52, endPage: 101 } },
      ],
    },
  },
  questionTypes: {
    hifdh: {
      id: "hifdh",
      label: { default: "Hifdh" },
      order: 1,
      operation: "subtract",
      perSectionDeductionCap: 50,
      inputCount: 1,
      inputs: [
        {
          id: "judge_correction",
          label: { default: "Judge Correction" },
          order: 1,
          role: "scored",
          control: "integerCounter",
          min: 0,
          max: 10,
          step: 1,
          perInputWeight: 3,
        },
      ],
    },
  },
  overrideRules: [],
  participantAdjustments: {},
};

export const participantDoc = {
  name: "Amina Rahman",
  age: 15,
  country: "Egypt",
  category: "CAT_A",
  school: "Demo Quran School",
  scheduled: "1",
  isDone: false,
  isActive: true,
  flag: "🇪🇬",
  parentsName: "Demo Parent",
  phoneNum: "+000000000",
  assignedQuestions: [27, 76],
  activeQuestion: 27,
};

export const legacyParticipantDoc = {
  ...participantDoc,
  email: "legacy@example.com",
  photo: "data:image/png;base64,AAAA",
  updatedAt: Timestamp.fromMillis(1_700_000_000_000),
};

export const juryDoc = {
  name: "Demo Jury One",
  currentQuestion: 1,
  hasFinishedEvaluating: false,
  isActive: true,
};

export const JURY_ID = "demo-jury-one";
export const PARTICIPANT_ID = "amina-rahman";

export const scoreDoc = {
  schemaVersion: 2,
  participantId: PARTICIPANT_ID,
  juryId: JURY_ID,
  questionNumber: 1,
  pageNumber: 27,
  categoryId: "CAT_A",
  configVersion: CONFIG_VERSION,
  scoringFingerprint: SCORING_FINGERPRINT,
  algorithmVersion: "jury-first-v2",
  assignmentHash: "c".repeat(64),
  values: { hifdh: { judge_correction: 1 } },
  source: { kind: "nativeV2" },
};

export const juryInputsDoc = {
  schemaVersion: 2,
  participantId: PARTICIPANT_ID,
  juryId: JURY_ID,
  categoryId: "CAT_A",
  configVersion: CONFIG_VERSION,
  scoringFingerprint: SCORING_FINGERPRINT,
  algorithmVersion: "jury-first-v2",
  assignmentHash: "c".repeat(64),
  values: { overall_bonus: { bonus: 2 } },
  source: { kind: "nativeV2" },
};

export async function seedEvent(overrides?: {
  event?: Record<string, unknown>;
}): Promise<void> {
  await seedAccess(EVENT_ID);
  await seed(async (d) => {
    await setDoc(doc(d, "events", EVENT_ID), {
      ...eventDoc,
      ...overrides?.event,
    });
    await setDoc(
      doc(d, "events", EVENT_ID, "app_config", "evaluation"),
      evaluationConfig
    );
    await setDoc(
      doc(d, "events", EVENT_ID, "participants", PARTICIPANT_ID),
      participantDoc
    );
    await setDoc(doc(d, "events", EVENT_ID, "jury", JURY_ID), {
      ...juryDoc,
      id: JURY_ID,
    });
  });
}
