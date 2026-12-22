#!/usr/bin/env vpx
/**
 * Provisions a new event: its descriptor and its config, validated first and
 * written in one batch, because an event with only one of them does not load.
 *
 * The target is either
 *   - the emulator: set FIRESTORE_EMULATOR_HOST; no credentials needed.
 *   - a real project: set GOOGLE_APPLICATION_CREDENTIALS to a service account key
 *     and pass --project <projectId>.
 *
 * Usage:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *     npx vpx scripts/provision-event.mts --event demo-2026 --project demo-fip-hifz
 */
import { initializeApp, applicationDefault, getApps } from "firebase-admin/app";
import {
  getFirestore,
  Timestamp as AdminTimestamp,
  type Firestore,
} from "firebase-admin/firestore";
import { Timestamp } from "firebase/firestore";
import { buildExampleEvaluationConfig } from "../src/evaluation/exampleConfigSeed";
import { validateEvaluationConfig } from "../src/evaluation/configValidation";
import type { EventEvaluationConfigV2 } from "../src/evaluation/types";

interface CliArgs {
  event: string;
  project: string;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Missing value for --${key}`);
      }
      args[key] = value;
      i++;
    }
  }
  return {
    event: args.event ?? "demo-2026",
    project:
      args.project ?? process.env.VITE_FIREBASE_PROJECT_ID ?? "demo-fip-hifz",
  };
}

/**
 * The config builder uses the client SDK's Timestamp, firebase-admin has its
 * own.
 */
function toAdminTimestamp(ts: Timestamp): AdminTimestamp {
  return AdminTimestamp.fromMillis(ts.toMillis());
}

/** A predictable "drawn" page for the seeded participants. */
function midpointPage(startPage: number, endPage: number): number {
  return Math.floor((startPage + endPage) / 2);
}

async function provisionEvent(
  db: Firestore,
  eventId: string,
  config: EventEvaluationConfigV2,
  provisionedAt: Timestamp
): Promise<void> {
  const configPath = `events/${eventId}/app_config/evaluation`;

  const batch = db.batch();

  batch.set(db.doc(`events/${eventId}`), {
    name: `Demo Event ${eventId}`,
    description: "Greenfield per-event evaluation trial event",
    status: "active",
    createdAt: toAdminTimestamp(provisionedAt),
    updatedAt: toAdminTimestamp(provisionedAt),
    evaluation: {
      schemaVersion: 2,
      mode: config.algorithmVersion,
      configVersion: config.configVersion,
      configPath,
      contentHash: config.contentHash,
      scoringFingerprint: config.scoringFingerprint,
      provisionedBy: "offline-admin-sdk",
      provisionedAt: toAdminTimestamp(provisionedAt),
    },
  });

  batch.set(db.doc(configPath), {
    ...config,
    provisionedAt: toAdminTimestamp(provisionedAt),
  });

  const categoryIds = Object.keys(config.categories);
  let participantIndex = 0;
  for (const categoryId of categoryIds) {
    const category = config.categories[categoryId];
    const assignedQuestions = category.questionSlots
      .slice()
      .sort((a, b) => a.questionNumber - b.questionNumber)
      .map((slot) => midpointPage(slot.pageRange.startPage, slot.pageRange.endPage));

    participantIndex++;
    const participantId = `participant-${categoryId.toLowerCase()}`;
    batch.set(db.doc(`events/${eventId}/participants/${participantId}`), {
      name: `Demo Participant ${participantIndex}`,
      age: 14 + participantIndex,
      country: "Demoland",
      category: categoryId,
      school: "Demo Quran School",
      scheduled: String(participantIndex),
      isDone: false,
      isActive: participantIndex === 1,
      flag: "🏳️",
      parentsName: "Demo Parent",
      phoneNum: "+000000000",
      assignedQuestions,
      activeQuestion: assignedQuestions[0] ?? 0,
    });
  }

  batch.set(db.doc(`events/${eventId}/jury/demo-jury-one`), {
    id: "demo-jury-one",
    name: "Demo Jury One",
    currentQuestion: 1,
    hasFinishedEvaluating: false,
    isActive: true,
  });

  await batch.commit();
}

async function main(): Promise<void> {
  const { event: eventId, project: projectId } = parseArgs(process.argv.slice(2));

  const provisionedAt = Timestamp.now();
  const config = await buildExampleEvaluationConfig(provisionedAt);

  const validation = validateEvaluationConfig(config);
  if (!validation.ok) {
    console.error(`Refusing to provision "${eventId}": config failed validation:`);
    for (const error of validation.errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (getApps().length === 0) {
    initializeApp(
      usingEmulator
        ? { projectId }
        : { credential: applicationDefault(), projectId }
    );
  }
  const db = getFirestore();

  console.log(
    `Provisioning event "${eventId}" on project "${projectId}" (${
      usingEmulator ? `emulator @ ${process.env.FIRESTORE_EMULATOR_HOST}` : "real project"
    })...`
  );

  await provisionEvent(db, eventId, config, provisionedAt);

  console.log(
    `Provisioned event "${eventId}": config "${config.configVersion}" ` +
      `(${Object.keys(config.categories).length} categories, ` +
      `${Object.keys(config.questionTypes).length} question types), ` +
      `${Object.keys(config.categories).length} participants, 1 jury member.`
  );
}

main().catch((error) => {
  console.error("Provisioning failed:", error);
  process.exit(1);
});
