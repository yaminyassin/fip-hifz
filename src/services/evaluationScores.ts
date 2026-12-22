import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  where,
  writeBatch,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import {
  validateAdjustmentValues,
  validateQuestionValues,
  type AdjustmentValueMap,
  type QuestionValueMap,
} from "@/evaluation/scoringEngine";
import {
  buildDefaultAdjustmentValues,
  computeAssignmentHash,
  hasCurrentProvenance,
  mergeAdjustmentValues,
  mergeQuestionValues,
} from "@/evaluation/configHelpers";
import { evaluationScoreDocId, juryEvaluationInputsDocId } from "@/evaluation/documentIds";
import type {
  EvaluationScoreV2,
  EventEvaluationConfigV2,
  JuryEvaluationInputsV2,
} from "@/evaluation/types";

/** Maximum operations Firestore accepts in a single batched write. */
const FIRESTORE_BATCH_LIMIT = 500;

/**
 * One document per participant, jury and question, and one per participant and
 * jury for the adjustments.
 */

export const EVALUATION_SCORES_COLLECTION = "evaluationScores";
export const JURY_EVALUATION_INPUTS_COLLECTION = "juryEvaluationInputs";

interface EvaluationWriteExpectation {
  categoryId: string;
  assignedQuestions: readonly number[];
  question?: {
    number: number;
    pageNumber: number;
  };
}

function assignedQuestionsMatch(
  current: unknown,
  expected: readonly number[]
): boolean {
  return Array.isArray(current) && current.length === expected.length &&
    current.every((value, index) => value === expected[index]);
}

async function writeEvaluationDocument(
  db: Firestore,
  eventId: string,
  participantId: string,
  expectation: EvaluationWriteExpectation,
  collectionName: string,
  documentId: string,
  data: Record<string, unknown>
): Promise<void> {
  const participantRef = doc(
    collection(db, getEventCollectionPath(eventId, "participants")),
    participantId
  );
  const evaluationRef = doc(
    collection(db, getEventCollectionPath(eventId, collectionName)),
    documentId
  );

  await runTransaction(db, async (transaction) => {
    const [participantSnapshot, existing] = await Promise.all([
      transaction.get(participantRef),
      transaction.get(evaluationRef),
    ]);
    if (!participantSnapshot.exists()) {
      throw new Error(`Participant ${JSON.stringify(participantId)} does not exist`);
    }
    const participant = participantSnapshot.data();
    if (participant.category !== expectation.categoryId) {
      throw new Error("Participant category changed before the evaluation write completed");
    }
    if (!assignedQuestionsMatch(
      participant.assignedQuestions,
      expectation.assignedQuestions
    )) {
      throw new Error("Participant assigned questions changed before the evaluation write completed");
    }
    if (expectation.question &&
      participant.assignedQuestions[expectation.question.number - 1] !==
        expectation.question.pageNumber) {
      throw new Error("Participant question page changed before the evaluation write completed");
    }
    // Preserve the original createdAt on re-saves; only stamp it on first write.
    const now = Timestamp.now();
    const timestamps = existing.exists()
      ? { updatedAt: now }
      : { createdAt: now, updatedAt: now };
    transaction.set(evaluationRef, { ...data, ...timestamps }, { merge: true });
    if (participant.evaluationStarted !== true) {
      transaction.update(participantRef, { evaluationStarted: true });
    }
  });
}

export interface SaveEvaluationScoreParams {
  eventId: string;
  participantId: string;
  juryId: string;
  questionNumber: number;
  pageNumber: number;
  categoryId: string;
  config: EventEvaluationConfigV2;
  values: QuestionValueMap;
  assignedQuestions: readonly number[];
}

/** Rejects values that the scoring engine would refuse. */
export async function saveEvaluationScore(
  params: SaveEvaluationScoreParams,
  db: Firestore = firestore
): Promise<void> {
  const validation = validateQuestionValues(params.config, params.values);
  if (!validation.ok) {
    throw new Error(
      `Refusing to save invalid evaluation score: ${validation.errors.join("; ")}`
    );
  }

  const assignmentHash = await computeAssignmentHash(
    params.participantId,
    params.categoryId,
    params.assignedQuestions
  );

  await writeEvaluationDocument(
    db,
    params.eventId,
    params.participantId,
    {
      categoryId: params.categoryId,
      assignedQuestions: params.assignedQuestions,
      question: {
        number: params.questionNumber,
        pageNumber: params.pageNumber,
      },
    },
    EVALUATION_SCORES_COLLECTION,
    await evaluationScoreDocId(params.participantId, params.juryId, params.questionNumber),
    {
      schemaVersion: 2,
      participantId: params.participantId,
      juryId: params.juryId,
      questionNumber: params.questionNumber,
      pageNumber: params.pageNumber,
      categoryId: params.categoryId,
      configVersion: params.config.configVersion,
      scoringFingerprint: params.config.scoringFingerprint,
      algorithmVersion: params.config.algorithmVersion,
      assignmentHash,
      values: params.values,
      source: { kind: "nativeV2" },
    }
  );
}

export interface SaveJuryEvaluationInputsParams {
  eventId: string;
  participantId: string;
  juryId: string;
  categoryId: string;
  config: EventEvaluationConfigV2;
  values: AdjustmentValueMap;
  assignedQuestions: readonly number[];
}

export async function saveJuryEvaluationInputs(
  params: SaveJuryEvaluationInputsParams,
  db: Firestore = firestore
): Promise<void> {
  const validation = validateAdjustmentValues(params.config, params.values);
  if (!validation.ok) {
    throw new Error(
      `Refusing to save invalid jury evaluation inputs: ${validation.errors.join("; ")}`
    );
  }

  const assignmentHash = await computeAssignmentHash(
    params.participantId,
    params.categoryId,
    params.assignedQuestions
  );

  await writeEvaluationDocument(
    db,
    params.eventId,
    params.participantId,
    {
      categoryId: params.categoryId,
      assignedQuestions: params.assignedQuestions,
    },
    JURY_EVALUATION_INPUTS_COLLECTION,
    await juryEvaluationInputsDocId(params.participantId, params.juryId),
    {
      schemaVersion: 2,
      participantId: params.participantId,
      juryId: params.juryId,
      categoryId: params.categoryId,
      configVersion: params.config.configVersion,
      scoringFingerprint: params.config.scoringFingerprint,
      algorithmVersion: params.config.algorithmVersion,
      assignmentHash,
      values: params.values,
      source: { kind: "nativeV2" },
    }
  );
}

export interface JuryMarks {
  /** Keyed by question number. A question with no stored score is absent. */
  scores: Record<number, QuestionValueMap>;
  adjustments: AdjustmentValueMap;
}

export interface LoadJuryMarksParams {
  eventId: string;
  participant: { id: string; category: string; assignedQuestions: readonly number[] };
  juryId: string;
  config: EventEvaluationConfigV2;
}

/** Reads a jury's marks for a participant. Documents left over from an earlier
 * page assignment or config are skipped, exactly as the ranking skips them. */
export async function loadJuryMarks(
  { eventId, participant, juryId, config }: LoadJuryMarksParams,
  db: Firestore = firestore
): Promise<JuryMarks> {
  const readOwn = (collectionName: string) =>
    getDocs(
      query(
        collection(db, getEventCollectionPath(eventId, collectionName)),
        where("participantId", "==", participant.id),
        where("juryId", "==", juryId)
      )
    );
  const [scoreDocs, adjustmentDocs, assignmentHash] = await Promise.all([
    readOwn(EVALUATION_SCORES_COLLECTION),
    readOwn(JURY_EVALUATION_INPUTS_COLLECTION),
    computeAssignmentHash(participant.id, participant.category, participant.assignedQuestions),
  ]);

  const marks: JuryMarks = { scores: {}, adjustments: buildDefaultAdjustmentValues(config) };
  for (const snapshot of scoreDocs.docs) {
    const score = snapshot.data() as EvaluationScoreV2;
    if (!hasCurrentProvenance(score, participant, config, assignmentHash)) continue;
    marks.scores[score.questionNumber] = mergeQuestionValues(config, score.values);
  }
  for (const snapshot of adjustmentDocs.docs) {
    const inputs = snapshot.data() as JuryEvaluationInputsV2;
    if (!hasCurrentProvenance(inputs, participant, config, assignmentHash)) continue;
    marks.adjustments = mergeAdjustmentValues(config, inputs.values);
  }
  return marks;
}

/**
 * For when other pages are assigned. A large clear takes several batches;
 * running it again completes one that was interrupted.
 */
export async function clearEvaluationScores(
  eventId: string,
  participantId: string,
  juryId: string,
  db: Firestore = firestore
): Promise<void> {
  const refs: DocumentReference[] = [];
  for (const collectionName of [EVALUATION_SCORES_COLLECTION, JURY_EVALUATION_INPUTS_COLLECTION]) {
    const collectionRef = collection(db, getEventCollectionPath(eventId, collectionName));
    const snapshot = await getDocs(
      query(collectionRef, where("participantId", "==", participantId), where("juryId", "==", juryId))
    );
    refs.push(...snapshot.docs.map((d) => d.ref));
  }
  for (let start = 0; start < refs.length; start += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(start, start + FIRESTORE_BATCH_LIMIT)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}
