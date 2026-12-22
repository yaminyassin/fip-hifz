#!/usr/bin/env vpx
/**
 * Moves inline base64 photos off `events/{eventId}/participants/{participantId}`
 * into `events/{eventId}/participantPhotos/{participantId}` and stamps
 * `hasPhoto` on the participant document.
 *
 * WHY THIS EXISTS. Firestore always delivers whole documents, so inline photos
 * force every list screen (`/participants`, `/admin`) and every live
 * `activeQuestion`/`isActive` update to download every participant's photo
 * blob. The app already reads both forms transparently (inline `photo` for
 * unmigrated events, `participantPhotos/{id}` when `hasPhoto === true`), so no
 * migration is required to keep live events working — running this script is an
 * optional post-deploy step that cuts Firestore bandwidth on existing events.
 *
 * SAFETY.
 * - Dry-run by default; pass `--apply` to write.
 * - Each participant's `participantPhotos/{id}` write and participant field
 *   update commit together in one atomic batch, bounded by both Firestore's
 *   500-op and 10 MiB payload limits, so a mid-run crash can never delete an
 *   inline photo without having persisted the external copy.
 * - Idempotent: already-migrated documents are skipped.
 *
 * Usage:
 *   # emulator
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx vpx scripts/migrate-participant-photos.mts
 *   # real project, inspect first
 *   GOOGLE_APPLICATION_CREDENTIALS=key.json npx vpx scripts/migrate-participant-photos.mts --project fip-hifz
 *   # then, only once the dry-run report looks right (after rules + hosting deploy)
 *   GOOGLE_APPLICATION_CREDENTIALS=key.json npx vpx scripts/migrate-participant-photos.mts --project fip-hifz --apply
 *
 *   --event <id>   restrict to one event
 */
import { pathToFileURL } from "node:url";
import { initializeApp, applicationDefault, getApps } from "firebase-admin/app";
import {
  FieldValue,
  getFirestore,
  type Firestore,
} from "firebase-admin/firestore";
import { PARTICIPANT_PHOTOS_COLLECTION } from "../src/lib/photo";

const MAX_BATCH_OPS = 400;
/** Conservative payload ceiling per batch (Firestore hard limit is 10 MiB). */
const MAX_BATCH_BYTES = 4 * 1024 * 1024;
const PER_WRITE_OVERHEAD_BYTES = 512;

export interface CliArgs {
  project: string;
  event: string | null;
  apply: boolean;
}

export function parseArgs(argv: readonly string[]): CliArgs {
  const args: Record<string, string> = {};
  let apply = false;
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--apply") {
      apply = true;
      continue;
    }
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Missing value for --${key}`);
      }
      args[key] = value;
      i++;
    } else {
      throw new Error(`Unexpected positional argument: ${token}`);
    }
  }
  return {
    project:
      args.project ?? process.env.VITE_FIREBASE_PROJECT_ID ?? "demo-fip-hifz",
    event: args.event ?? null,
    apply,
  };
}

export type ParticipantPhotoAction =
  | { kind: "skip" }
  | { kind: "clear-empty" }
  | { kind: "move"; photo: string; bytes: number };

export function classifyParticipantPhoto(
  data: Readonly<Record<string, unknown>>
): ParticipantPhotoAction {
  const rawPhoto = data.photo;
  if (typeof rawPhoto === "string") {
    const trimmed = rawPhoto.trim();
    if (trimmed.length > 0) {
      return {
        kind: "move",
        photo: trimmed,
        bytes: Buffer.byteLength(trimmed, "utf8"),
      };
    }
    return { kind: "clear-empty" };
  }
  return { kind: "skip" };
}

export interface PlannedParticipantMigration {
  participantId: string;
  action: Exclude<ParticipantPhotoAction, { kind: "skip" }>;
}

export function chunkMigrationPlan(
  items: readonly PlannedParticipantMigration[],
  maxOps = MAX_BATCH_OPS,
  maxBytes = MAX_BATCH_BYTES
): PlannedParticipantMigration[][] {
  const batches: PlannedParticipantMigration[][] = [];
  let current: PlannedParticipantMigration[] = [];
  let currentOps = 0;
  let currentBytes = 0;

  for (const item of items) {
    const ops = item.action.kind === "move" ? 2 : 1;
    const bytes =
      (item.action.kind === "move" ? item.action.bytes : 0) +
      ops * PER_WRITE_OVERHEAD_BYTES;

    if (
      current.length > 0 &&
      (currentOps + ops > maxOps || currentBytes + bytes > maxBytes)
    ) {
      batches.push(current);
      current = [];
      currentOps = 0;
      currentBytes = 0;
    }

    current.push(item);
    currentOps += ops;
    currentBytes += bytes;
  }

  if (current.length > 0) batches.push(current);
  return batches;
}

interface EventMigrationPlan {
  eventId: string;
  totalParticipants: number;
  items: PlannedParticipantMigration[];
  moveCount: number;
  clearEmptyCount: number;
  totalPhotoBytes: number;
}

async function planEvent(
  db: Firestore,
  eventId: string
): Promise<EventMigrationPlan> {
  const snapshot = await db
    .collection(`events/${eventId}/participants`)
    .get();
  const items: PlannedParticipantMigration[] = [];
  let moveCount = 0;
  let clearEmptyCount = 0;
  let totalPhotoBytes = 0;

  for (const docSnap of snapshot.docs) {
    const action = classifyParticipantPhoto(docSnap.data());
    if (action.kind === "skip") continue;
    items.push({ participantId: docSnap.id, action });
    if (action.kind === "move") {
      moveCount++;
      totalPhotoBytes += action.bytes;
    } else {
      clearEmptyCount++;
    }
  }

  return {
    eventId,
    totalParticipants: snapshot.size,
    items,
    moveCount,
    clearEmptyCount,
    totalPhotoBytes,
  };
}

async function applyEventPlan(
  db: Firestore,
  plan: EventMigrationPlan
): Promise<number> {
  const batches = chunkMigrationPlan(plan.items);
  for (const group of batches) {
    const batch = db.batch();
    for (const item of group) {
      const participantRef = db.doc(
        `events/${plan.eventId}/participants/${item.participantId}`
      );
      if (item.action.kind === "move") {
        const photoRef = db.doc(
          `events/${plan.eventId}/${PARTICIPANT_PHOTOS_COLLECTION}/${item.participantId}`
        );
        batch.set(photoRef, {
          photo: item.action.photo,
          updatedAt: FieldValue.serverTimestamp(),
        });
        batch.update(participantRef, {
          hasPhoto: true,
          photo: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        batch.update(participantRef, {
          hasPhoto: false,
          photo: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }
    await batch.commit();
  }
  return batches.length;
}

async function main(): Promise<void> {
  const { project, event, apply } = parseArgs(process.argv.slice(2));
  const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

  if (getApps().length === 0) {
    initializeApp(
      usingEmulator
        ? { projectId: project }
        : { credential: applicationDefault(), projectId: project }
    );
  }
  const db = getFirestore();

  console.log(
    `Migrating inline participant photos on "${project}" (${
      usingEmulator
        ? `emulator @ ${process.env.FIRESTORE_EMULATOR_HOST}`
        : "REAL PROJECT"
    })`
  );
  console.log(apply ? "MODE: apply (writes)" : "MODE: dry run (no writes)");
  console.log("");

  const eventIds = event
    ? [event]
    : (await db.collection("events").get()).docs.map((d) => d.id).sort();

  const plans: EventMigrationPlan[] = [];
  for (const eventId of eventIds) {
    plans.push(await planEvent(db, eventId));
  }

  for (const plan of plans) {
    if (plan.items.length === 0) {
      console.log(
        `  ${plan.eventId}: already migrated (${plan.totalParticipants} participants)`
      );
      continue;
    }
    const mb = (plan.totalPhotoBytes / (1024 * 1024)).toFixed(2);
    console.log(
      `  ${plan.eventId}: ${plan.moveCount} photo(s) to move (${mb} MB), ` +
        `${plan.clearEmptyCount} empty inline photo field(s) to clear ` +
        `(out of ${plan.totalParticipants} participants)`
    );
  }

  const todo = plans.filter((p) => p.items.length > 0);
  console.log("");
  if (todo.length === 0) {
    console.log("Nothing to do.");
    return;
  }

  if (!apply) {
    console.log(
      `${todo.length} event(s) have inline photos to migrate. Re-run with --apply to write.`
    );
    return;
  }

  for (const plan of todo) {
    const batchCount = await applyEventPlan(db, plan);
    console.log(
      `  ${plan.eventId}: migrated ${plan.moveCount} photo(s), cleared ${plan.clearEmptyCount} empty field(s) in ${batchCount} batch(es)`
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error("Photo migration failed:", error);
    process.exit(1);
  });
}
