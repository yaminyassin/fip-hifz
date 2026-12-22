import { Timestamp } from "firebase/firestore";
import type { Participant } from "@/models/models";
import {
  buildDefaultAdjustmentValues,
  computeAssignmentHash,
  hasCurrentProvenance,
} from "./configHelpers";
import {
  scoreJury,
  scoreParticipant,
  type AdjustmentValueMap,
  type JuryScoreResult,
  type QuestionValueMap,
} from "./scoringEngine";
import type {
  EvaluationScoreV2,
  EventEvaluationConfigV2,
  JuryEvaluationInputsV2,
  NativeV2Source,
} from "./types";

/**
 * `finalScore` is -1 until the participant is done and at least one jury has
 * scored every question.
 */
export type ParticipantWithScores = Participant & {
  finalScore: number;
  juryResults: Record<string, JuryScoreResult>;
  juryIds: string[];
  scoringError?: string;
};

type ScoringOutcome = Pick<
  ParticipantWithScores,
  "finalScore" | "juryResults" | "juryIds" | "scoringError"
>;

export type RawEvaluationScoreDoc = Omit<EvaluationScoreV2, "source"> & {
  source: NativeV2Source;
};

export type RawJuryEvaluationInputsDoc = Omit<JuryEvaluationInputsV2, "source"> & {
  source: NativeV2Source;
};

type DecodeResult<T> =
  | { ok: true; value: T }
  | { ok: false; participantId?: string; error: string };

const SCORE_DOCUMENT_KEYS = new Set([
  "schemaVersion",
  "participantId",
  "juryId",
  "questionNumber",
  "pageNumber",
  "categoryId",
  "configVersion",
  "scoringFingerprint",
  "algorithmVersion",
  "assignmentHash",
  "values",
  "source",
  "createdAt",
  "updatedAt",
]);

const ADJUSTMENT_DOCUMENT_KEYS = new Set([
  "schemaVersion",
  "participantId",
  "juryId",
  "categoryId",
  "configVersion",
  "scoringFingerprint",
  "algorithmVersion",
  "assignmentHash",
  "values",
  "source",
  "createdAt",
  "updatedAt",
]);

const SOURCE_KEYS = new Set(["kind"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  expectedKeys: ReadonlySet<string>
): boolean {
  const actualKeys = Object.keys(value);
  if (actualKeys.length !== expectedKeys.size) return false;
  for (let i = 0; i < actualKeys.length; i++) {
    if (!expectedKeys.has(actualKeys[i])) return false;
  }
  return true;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isNestedNumberMap(value: unknown): boolean {
  if (!isRecord(value)) return false;
  for (const inputs of Object.values(value)) {
    if (!isRecord(inputs)) return false;
    for (const input of Object.values(inputs)) {
      if (typeof input !== "number" || !Number.isFinite(input)) return false;
    }
  }
  return true;
}

function invalidDocument<T>(
  kind: string,
  data: Record<string, unknown> | null,
  detail: string
): DecodeResult<T> {
  return {
    ok: false,
    participantId:
      data && typeof data.participantId === "string"
        ? data.participantId
        : undefined,
    error: `invalid ${kind} document: ${detail}`,
  };
}

function hasValidCommonBoundary(data: Record<string, unknown>): boolean {
  return (
    isNonEmptyString(data.participantId) &&
    isNonEmptyString(data.juryId) &&
    isNonEmptyString(data.categoryId) &&
    isNonEmptyString(data.configVersion) &&
    isNonEmptyString(data.scoringFingerprint) &&
    (data.algorithmVersion === "legacy-lisbon-display-v1" ||
      data.algorithmVersion === "jury-first-v2") &&
    isNonEmptyString(data.assignmentHash) &&
    data.createdAt instanceof Timestamp &&
    data.updatedAt instanceof Timestamp
  );
}

function hasGreenfieldSource(data: Record<string, unknown>): boolean {
  return (
    isRecord(data.source) &&
    hasExactKeys(data.source, SOURCE_KEYS) &&
    data.source.kind === "nativeV2"
  );
}

function decodeEvaluationScoreDoc(
  data: unknown
): DecodeResult<RawEvaluationScoreDoc> {
  const record = isRecord(data) ? data : null;
  if (!record) return invalidDocument("evaluation score", null, "expected an object");
  if (!hasExactKeys(record, SCORE_DOCUMENT_KEYS)) {
    return invalidDocument("evaluation score", record, "fields do not match the V2 boundary");
  }
  if (record.schemaVersion !== 2) {
    return invalidDocument("evaluation score", record, "schemaVersion must be 2");
  }
  if (!hasGreenfieldSource(record)) {
    return invalidDocument("evaluation score", record, "source.kind must be nativeV2");
  }
  if (!hasValidCommonBoundary(record)) {
    return invalidDocument(
      "evaluation score",
      record,
      "missing or invalid provenance/timestamp fields"
    );
  }
  if (!Number.isInteger(record.questionNumber) || !Number.isInteger(record.pageNumber)) {
    return invalidDocument(
      "evaluation score",
      record,
      "questionNumber and pageNumber must be integers"
    );
  }
  if (!isNestedNumberMap(record.values)) {
    return invalidDocument(
      "evaluation score",
      record,
      "values must be a nested finite-number map"
    );
  }
  return { ok: true, value: record as unknown as RawEvaluationScoreDoc };
}

function decodeJuryEvaluationInputsDoc(
  data: unknown
): DecodeResult<RawJuryEvaluationInputsDoc> {
  const record = isRecord(data) ? data : null;
  if (!record) return invalidDocument("jury evaluation inputs", null, "expected an object");
  if (!hasExactKeys(record, ADJUSTMENT_DOCUMENT_KEYS)) {
    return invalidDocument(
      "jury evaluation inputs",
      record,
      "fields do not match the V2 boundary"
    );
  }
  if (record.schemaVersion !== 2) {
    return invalidDocument("jury evaluation inputs", record, "schemaVersion must be 2");
  }
  if (!hasGreenfieldSource(record)) {
    return invalidDocument("jury evaluation inputs", record, "source.kind must be nativeV2");
  }
  if (!hasValidCommonBoundary(record)) {
    return invalidDocument(
      "jury evaluation inputs",
      record,
      "missing or invalid provenance/timestamp fields"
    );
  }
  if (!isNestedNumberMap(record.values)) {
    return invalidDocument(
      "jury evaluation inputs",
      record,
      "values must be a nested finite-number map"
    );
  }
  return { ok: true, value: record as unknown as RawJuryEvaluationInputsDoc };
}

interface DecodedDocuments<T> {
  byParticipant: Map<string, T[]>;
  errorByParticipant: Map<string, string>;
  /** From a document that does not say whose it is: it may be anybody's. */
  errorForAll: string | null;
}

function decodeAll<T extends { participantId: string }>(
  documents: readonly unknown[],
  decode: (document: unknown) => DecodeResult<T>
): DecodedDocuments<T> {
  const decoded: DecodedDocuments<T> = {
    byParticipant: new Map(),
    errorByParticipant: new Map(),
    errorForAll: null,
  };
  for (const document of documents) {
    const result = decode(document);
    if (result.ok) {
      const { participantId } = result.value;
      const own = decoded.byParticipant.get(participantId);
      if (own) own.push(result.value);
      else decoded.byParticipant.set(participantId, [result.value]);
    } else if (result.participantId) {
      decoded.errorByParticipant.set(result.participantId, result.error);
    } else {
      decoded.errorForAll = result.error;
    }
  }
  return decoded;
}

const errorFor = (decoded: DecodedDocuments<unknown>, participantId: string) =>
  decoded.errorForAll ?? decoded.errorByParticipant.get(participantId);

const failed = (scoringError: string): ScoringOutcome => ({
  finalScore: -1,
  juryResults: {},
  juryIds: [],
  scoringError,
});

async function scoreOne(
  participant: Participant,
  allScores: DecodedDocuments<RawEvaluationScoreDoc>,
  allInputs: DecodedDocuments<RawJuryEvaluationInputsDoc>,
  config: EventEvaluationConfigV2
): Promise<ScoringOutcome> {
  const { id, category: categoryId, assignedQuestions } = participant;
  const category = config.categories[categoryId];
  if (!category) return failed(`category "${categoryId}" is not defined in this event's config`);

  const documentError = errorFor(allScores, id) ?? errorFor(allInputs, id);
  if (documentError !== undefined) return failed(documentError);

  const scores = allScores.byParticipant.get(id) ?? [];
  const inputs = allInputs.byParticipant.get(id) ?? [];
  if (scores.length + inputs.length === 0) return { finalScore: -1, juryResults: {}, juryIds: [] };
  const assignmentHash = await computeAssignmentHash(id, categoryId, assignedQuestions);

  const questionsByJury = new Map<string, Map<number, QuestionValueMap>>();
  for (const score of scores) {
    if (!hasCurrentProvenance(score, participant, config, assignmentHash)) continue;
    const { juryId, questionNumber, pageNumber, values } = score;
    if (questionNumber < 1 || questionNumber > category.questionCount) {
      return failed(
        `invalid evaluation score document: questionNumber ${questionNumber} is outside category range 1-${category.questionCount}`
      );
    }
    const assignedPage = assignedQuestions[questionNumber - 1];
    if (pageNumber !== assignedPage) {
      return failed(
        `invalid evaluation score document: pageNumber ${pageNumber} does not match assigned page ${String(assignedPage)} for question ${questionNumber}`
      );
    }
    const questions = questionsByJury.get(juryId) ?? new Map<number, QuestionValueMap>();
    if (questions.has(questionNumber)) {
      return failed(
        `duplicate evaluation score documents for jury "${juryId}", question ${questionNumber}`
      );
    }
    questions.set(questionNumber, values);
    questionsByJury.set(juryId, questions);
  }

  const adjustmentsByJury = new Map<string, AdjustmentValueMap>();
  for (const input of inputs) {
    if (!hasCurrentProvenance(input, participant, config, assignmentHash)) continue;
    if (adjustmentsByJury.has(input.juryId)) {
      return failed(`duplicate jury evaluation input documents for jury "${input.juryId}"`);
    }
    adjustmentsByJury.set(input.juryId, input.values);
  }

  const questionNumbers = Array.from({ length: category.questionCount }, (_, index) => index + 1);
  const defaultAdjustments = buildDefaultAdjustmentValues(config);
  const results = new Map<string, JuryScoreResult>();
  for (const [juryId, questions] of questionsByJury) {
    // A jury that has not scored every question is still at work and left out.
    // One that has, and still cannot be scored, has invalid marks: that must
    // not go unnoticed.
    if (!questionNumbers.every((questionNumber) => questions.has(questionNumber))) continue;
    const result = scoreJury(
      config,
      questionNumbers,
      questions,
      adjustmentsByJury.get(juryId) ?? defaultAdjustments
    );
    if (!result.ok) {
      return failed(`invalid evaluation for jury "${juryId}": ${result.errors.join("; ")}`);
    }
    results.set(juryId, result.value);
  }

  const outcome = {
    finalScore: -1,
    juryResults: Object.fromEntries(results),
    juryIds: [...results.keys()].sort(),
  };
  if (!participant.isDone || results.size === 0) return outcome;

  const total = scoreParticipant(results);
  return total.ok
    ? { ...outcome, finalScore: total.value }
    : { ...outcome, scoringError: total.errors.join("; ") };
}

/**
 * Scores everybody again from the stored documents. That takes a few
 * milliseconds for a whole event, so nothing is carried over between calls.
 */
export async function scoreParticipants(
  participants: readonly Participant[],
  scoreDocuments: readonly unknown[],
  inputDocuments: readonly unknown[],
  config: EventEvaluationConfigV2
): Promise<ParticipantWithScores[]> {
  const scores = decodeAll(scoreDocuments, decodeEvaluationScoreDoc);
  const inputs = decodeAll(inputDocuments, decodeJuryEvaluationInputsDoc);
  return Promise.all(
    participants.map(async (participant) => ({
      ...participant,
      ...(await scoreOne(participant, scores, inputs, config)),
    }))
  );
}
