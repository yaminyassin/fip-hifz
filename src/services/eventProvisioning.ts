import {
  Timestamp,
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  runTransaction,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { stampDraft, type ConfigDraft } from "@/evaluation/configDraft";
import { normalizeGeneratedIds } from "@/evaluation/configIds";
import { classifyConfigChange, type ConfigChangeKind } from "@/evaluation/configSemantics";
import { validateEvaluationConfig } from "@/evaluation/configValidation";
import { loadEvaluationConfig } from "@/evaluation/eventDescriptor";
import {
  EVALUATION_SCORES_COLLECTION,
  JURY_EVALUATION_INPUTS_COLLECTION,
} from "@/services/evaluationScores";
import type {
  EventEvaluationConfigV2,
  EventEvaluationDescriptorV2,
} from "@/evaluation/types";

/**
 * Creates and changes an event's config from the browser.
 *
 * The descriptor on the event and the config have to agree, or the event does
 * not load, so they are always written in one batch. What would not load is
 * refused before anything is written, see `preflight`.
 */

export function configPathFor(eventId: string): string {
  return `events/${eventId}/app_config/evaluation`;
}

function descriptorFor(
  eventId: string,
  config: EventEvaluationConfigV2
): EventEvaluationDescriptorV2 {
  return {
    schemaVersion: 2,
    mode: config.algorithmVersion,
    configVersion: config.configVersion,
    configPath: configPathFor(eventId),
    contentHash: config.contentHash,
    scoringFingerprint: config.scoringFingerprint,
    provisionedBy: "in-app-editor",
    provisionedAt: config.provisionedAt,
  };
}

export type PreflightResult =
  | { ok: true; config: EventEvaluationConfigV2 }
  | { ok: false; reason: string; errors: string[] };

/**
 * Puts the stamped config through the app's own loader, with readers from
 * memory.
 */
export async function preflight(
  eventId: string,
  draft: ConfigDraft,
  provisionedAt: Timestamp = Timestamp.now()
): Promise<PreflightResult> {
  let config: EventEvaluationConfigV2;
  try {
    config = await stampDraft(draft, provisionedAt);
  } catch (error) {
    return {
      ok: false,
      reason: "could not compute the configuration hashes",
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }

  const validation = validateEvaluationConfig(config);
  if (!validation.ok) {
    return {
      ok: false,
      reason: "the configuration is not valid",
      errors: validation.errors,
    };
  }

  const descriptor = descriptorFor(eventId, config);
  const loaded = await loadEvaluationConfig(eventId, {
    getEventDocument: async () => ({ evaluation: descriptor }),
    getConfigDocument: async (path) =>
      path === descriptor.configPath ? config : undefined,
  });

  if (loaded.status !== "ready") {
    // A bug in this module, not in the organizer's input.
    return {
      ok: false,
      reason: "the configuration would not load after publishing",
      errors: [loaded.reason],
    };
  }

  return { ok: true, config };
}

export interface CreateEventParams {
  eventId: string;
  name: string;
  description?: string;
  eventPassword: string;
  draft: ConfigDraft;
  provisionedAt?: Timestamp;
}

export async function createEvent(
  params: CreateEventParams,
  db: Firestore = firestore
): Promise<EventEvaluationConfigV2> {
  const provisionedAt = params.provisionedAt ?? Timestamp.now();

  const existing = await getDoc(doc(db, "events", params.eventId));
  if (existing.exists()) {
    throw new Error(
      `An event with the id "${params.eventId}" already exists. Choose a different name.`
    );
  }

  // Nothing is published yet, so every generated id may change.
  const { draft: named } = normalizeGeneratedIds(params.draft);

  const checked = await preflight(params.eventId, named, provisionedAt);
  if (!checked.ok) {
    throw new Error(`${checked.reason}: ${checked.errors.join("; ")}`);
  }
  const config = checked.config;

  const batch = writeBatch(db);
  batch.set(doc(db, "events", params.eventId), {
    name: params.name,
    description: params.description ?? "",
    status: "active",
    createdAt: provisionedAt,
    updatedAt: provisionedAt,
    evaluation: descriptorFor(params.eventId, config),
  });
  batch.set(doc(db, configPathFor(params.eventId)), config);
  batch.set(
    doc(db, "events", params.eventId, "app_config", "auth_settings"),
    { eventPassword: params.eventPassword, createdAt: provisionedAt }
  );
  await batch.commit();

  return config;
}

export async function countEvaluationDocs(
  eventId: string,
  db: Firestore = firestore
): Promise<{ scores: number; adjustments: number; total: number }> {
  const [scores, adjustments] = await Promise.all([
    getCountFromServer(
      collection(db, getEventCollectionPath(eventId, EVALUATION_SCORES_COLLECTION))
    ),
    getCountFromServer(
      collection(
        db,
        getEventCollectionPath(eventId, JURY_EVALUATION_INPUTS_COLLECTION)
      )
    ),
  ]);
  const s = scores.data().count;
  const a = adjustments.data().count;
  return { scores: s, adjustments: a, total: s + a };
}

export type EditGuardVerdict =
  | { kind: "none" }
  /** Safe to publish: no scores exist yet, or the edit is cosmetic. */
  | { kind: "allow"; reason: string }
  /** Publishing invalidates existing scores. Needs explicit acknowledgement. */
  | { kind: "requireRescore"; affectedDocuments: number; reason: string }
  /** Refused outright — publishing would corrupt or strand live data. */
  | { kind: "block"; reason: string };

export interface EditGuardInput {
  published: EventEvaluationConfigV2;
  candidate: EventEvaluationConfigV2;
  categoriesInUse: ReadonlySet<string>;
  categoriesWithAssignments: ReadonlySet<string>;
  evaluationDocumentCount: number;
}

/**
 * Decides whether a changed config may be published. Changed rules invalidate
 * every recorded score; changed labels do not, see configSemantics.ts.
 */
export function evaluateEditGuard(input: EditGuardInput): EditGuardVerdict {
  const change: ConfigChangeKind = classifyConfigChange(
    input.published,
    input.candidate
  );
  if (change === "none") return { kind: "none" };

  // These would strand participants, whether there are scores or not.
  for (const categoryId of input.categoriesInUse) {
    if (!(categoryId in input.candidate.categories)) {
      return {
        kind: "block",
        reason:
          `Category "${categoryId}" still has participants assigned to it. ` +
          `Move or remove those participants before deleting the category.`,
      };
    }
  }

  for (const categoryId of input.categoriesWithAssignments) {
    const before = input.published.categories[categoryId]?.questionCount;
    const after = input.candidate.categories[categoryId]?.questionCount;
    if (before !== undefined && after !== undefined && before !== after) {
      return {
        kind: "block",
        reason:
          `Category "${categoryId}" has participants with questions already ` +
          `assigned, so its question count cannot change from ${before} to ${after}. ` +
          `Clear those assignments first.`,
      };
    }
  }

  if (change === "cosmetic") {
    return {
      kind: "allow",
      reason:
        "Only labels and images changed, so existing scores stay valid.",
    };
  }

  if (input.evaluationDocumentCount === 0) {
    return {
      kind: "allow",
      reason: "No scores have been recorded yet.",
    };
  }

  return {
    kind: "requireRescore",
    affectedDocuments: input.evaluationDocumentCount,
    reason:
      `This changes how scores are calculated. ` +
      `${input.evaluationDocumentCount} recorded evaluation document(s) were ` +
      `scored under the previous rules and will stop counting towards the ` +
      `ranking until they are re-entered.`,
  };
}

/**
 * Compares the stored hash first, so that two organizers cannot overwrite each
 * other.
 */
export async function publishRevision(
  eventId: string,
  draft: ConfigDraft,
  expectedContentHash: string,
  db: Firestore = firestore,
  provisionedAt: Timestamp = Timestamp.now(),
  /** Scores refer to these ids, so they are never renamed. */
  publishedIds: ReadonlySet<string> = new Set()
): Promise<EventEvaluationConfigV2> {
  const { draft: named } = normalizeGeneratedIds(draft, publishedIds);
  const checked = await preflight(eventId, named, provisionedAt);
  if (!checked.ok) {
    throw new Error(`${checked.reason}: ${checked.errors.join("; ")}`);
  }
  const config = checked.config;

  const eventRef = doc(db, "events", eventId);
  const configRef = doc(db, configPathFor(eventId));

  await runTransaction(db, async (transaction) => {
    const configSnapshot = await transaction.get(configRef);
    if (!configSnapshot.exists()) {
      throw new Error(
        `Event "${eventId}" has no configuration to revise. Create it first.`
      );
    }
    const currentHash = configSnapshot.data().contentHash;
    if (currentHash !== expectedContentHash) {
      throw new Error(
        "This event's configuration changed in another window since you " +
          "started editing. Reload and reapply your changes."
      );
    }

    const eventSnapshot = await transaction.get(eventRef);
    if (eventSnapshot.data()?.configLocked === true) {
      throw new Error(
        "This event's configuration is frozen and can no longer be changed."
      );
    }

    transaction.set(configRef, config);
    transaction.update(eventRef, {
      evaluation: descriptorFor(eventId, config),
      updatedAt: provisionedAt,
    });
  });

  return config;
}

/**
 * Cannot be undone: firestore.rules refuses every later change, so the config
 * cannot change under a competition that is being scored.
 */
export async function lockConfig(
  eventId: string,
  db: Firestore = firestore
): Promise<void> {
  const { updateDoc } = await import("firebase/firestore");
  await updateDoc(doc(db, "events", eventId), { configLocked: true });
}

/**
 * Deletes every mark of the event. Running it again completes a deletion that
 * was interrupted.
 */
export async function resetEvaluation(
  eventId: string,
  db: Firestore = firestore
): Promise<number> {
  const FIRESTORE_BATCH_LIMIT = 500;
  let deleted = 0;
  for (const collectionName of [
    EVALUATION_SCORES_COLLECTION,
    JURY_EVALUATION_INPUTS_COLLECTION,
  ]) {
    const snapshot = await getDocs(
      collection(db, getEventCollectionPath(eventId, collectionName))
    );
    const refs = snapshot.docs.map((d) => d.ref);
    for (let start = 0; start < refs.length; start += FIRESTORE_BATCH_LIMIT) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(start, start + FIRESTORE_BATCH_LIMIT)) {
        batch.delete(ref);
      }
      await batch.commit();
      deleted += Math.min(FIRESTORE_BATCH_LIMIT, refs.length - start);
    }
  }
  return deleted;
}
