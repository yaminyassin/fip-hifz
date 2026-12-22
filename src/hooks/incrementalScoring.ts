import { Timestamp } from "firebase/firestore";
import type { Participant } from "@/models/models";
import {
  scoreJury,
  scoreParticipant,
  type JuryScoreResult,
  type QuestionValueMap,
  type AdjustmentValueMap,
} from "@/evaluation/scoringEngine";
import {
  buildDefaultAdjustmentValues,
  computeAssignmentHash,
  hasCurrentProvenance,
} from "@/evaluation/configHelpers";
import type {
  EvaluationScoreV2,
  EventEvaluationConfigV2,
  JuryEvaluationInputsV2,
  NativeV2Source,
} from "@/evaluation/types";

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

export type ScoringOutcome = Pick<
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

export function decodeEvaluationScoreDoc(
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

export function decodeJuryEvaluationInputsDoc(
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

function scoringFailure(error: string): ScoringOutcome {
  return {
    finalScore: -1,
    juryResults: {},
    juryIds: [],
    scoringError: error,
  };
}

const UNSCORED_OUTCOME: ScoringOutcome = {
  finalScore: -1,
  juryResults: {},
  juryIds: [],
};

function groupByLogicalKey<T>(
  documents: readonly T[],
  keyOf: (document: T) => string
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const document of documents) {
    const key = keyOf(document);
    const group = groups.get(key) ?? [];
    group.push(document);
    groups.set(key, group);
  }
  return groups;
}

/**
 * The one place where a participant is scored, for the live and the one-off
 * computation alike.
 */
function scoreDecodedParticipant(
  participant: Participant,
  scoreDocs: readonly RawEvaluationScoreDoc[],
  adjustmentDocs: readonly RawJuryEvaluationInputsDoc[],
  config: EventEvaluationConfigV2,
  assignmentHash: string,
  scoreBoundaryError: string | null,
  adjustmentBoundaryError: string | null
): ScoringOutcome {
  const category = config.categories[participant.category];
  if (!category) {
    return scoringFailure(
      `category "${participant.category}" is not defined in this event's config`
    );
  }

  if (scoreBoundaryError !== null) {
    return scoringFailure(scoreBoundaryError);
  }

  const currentScoreDocs: RawEvaluationScoreDoc[] = [];
  for (const scoreDoc of scoreDocs) {
    if (!hasCurrentProvenance(scoreDoc, participant, config, assignmentHash)) continue;
    if (scoreDoc.questionNumber < 1 || scoreDoc.questionNumber > category.questionCount) {
      return scoringFailure(
        `invalid evaluation score document: questionNumber ${scoreDoc.questionNumber} is outside category range 1-${category.questionCount}`
      );
    }
    const assignedPage = participant.assignedQuestions[scoreDoc.questionNumber - 1];
    if (scoreDoc.pageNumber !== assignedPage) {
      return scoringFailure(
        `invalid evaluation score document: pageNumber ${scoreDoc.pageNumber} does not match assigned page ${String(assignedPage)} for question ${scoreDoc.questionNumber}`
      );
    }
    currentScoreDocs.push(scoreDoc);
  }

  if (adjustmentBoundaryError !== null) {
    return scoringFailure(adjustmentBoundaryError);
  }

  const currentAdjustmentDocs: RawJuryEvaluationInputsDoc[] = [];
  for (const adjustmentDoc of adjustmentDocs) {
    if (hasCurrentProvenance(adjustmentDoc, participant, config, assignmentHash)) {
      currentAdjustmentDocs.push(adjustmentDoc);
    }
  }

  const scoreGroups = groupByLogicalKey(
    currentScoreDocs,
    (document) => JSON.stringify([document.juryId, document.questionNumber])
  );
  for (const documents of scoreGroups.values()) {
    if (documents.length > 1) {
      const duplicate = documents[0];
      return scoringFailure(
        `duplicate evaluation score documents for jury "${duplicate.juryId}", question ${duplicate.questionNumber}`
      );
    }
  }

  const adjustmentGroups = groupByLogicalKey(
    currentAdjustmentDocs,
    (document) => document.juryId
  );
  for (const [juryId, documents] of adjustmentGroups) {
    if (documents.length > 1) {
      return scoringFailure(
        `duplicate jury evaluation input documents for jury "${juryId}"`
      );
    }
  }

  const questionValuesByJury = new Map<string, Map<number, QuestionValueMap>>();
  for (const documents of scoreGroups.values()) {
    const scoreDoc = documents[0];
    const juryMap = questionValuesByJury.get(scoreDoc.juryId) ?? new Map();
    juryMap.set(scoreDoc.questionNumber, scoreDoc.values);
    questionValuesByJury.set(scoreDoc.juryId, juryMap);
  }

  const adjustmentValuesByJury = new Map<string, AdjustmentValueMap>();
  for (const documents of adjustmentGroups.values()) {
    const adjustmentDoc = documents[0];
    adjustmentValuesByJury.set(adjustmentDoc.juryId, adjustmentDoc.values);
  }

  const juryIdsWithAnyData = new Set([
    ...questionValuesByJury.keys(),
    ...adjustmentValuesByJury.keys(),
  ]);

  if (juryIdsWithAnyData.size === 0) {
    return UNSCORED_OUTCOME;
  }

  const assignedQuestionNumbers = Array.from(
    { length: category.questionCount },
    (_, i) => i + 1
  );
  const defaultAdjustments = buildDefaultAdjustmentValues(config);

  const juryResults: Record<string, JuryScoreResult> = {};
  for (const juryId of juryIdsWithAnyData) {
    const questionValues = questionValuesByJury.get(juryId) ?? new Map();
    const adjustmentValues = adjustmentValuesByJury.get(juryId) ?? defaultAdjustments;

    // A jury that has not scored every question is still at work and left out.
    // One that has, and still cannot be scored, has invalid marks: that must
    // not go unnoticed.
    const hasEveryQuestion = assignedQuestionNumbers.every((q) => questionValues.has(q));
    if (!hasEveryQuestion) continue;

    const result = scoreJury(config, assignedQuestionNumbers, questionValues, adjustmentValues);
    if (!result.ok) {
      return scoringFailure(
        `invalid evaluation for jury "${juryId}": ${result.errors.join("; ")}`
      );
    }
    juryResults[juryId] = result.value;
  }

  const juryIds = Object.keys(juryResults).sort();
  if (!participant.isDone || juryIds.length === 0) {
    return { finalScore: -1, juryResults, juryIds };
  }

  const juryResultsMap = new Map(juryIds.map((id) => [id, juryResults[id]]));
  const aggregate = scoreParticipant(juryResultsMap);
  return {
    finalScore: aggregate.ok ? aggregate.value : -1,
    juryResults,
    juryIds,
    ...(!aggregate.ok && { scoringError: aggregate.errors.join("; ") }),
  };
}

export async function computeParticipantScoring(
  participant: Participant,
  scoreDocs: readonly unknown[],
  adjustmentDocs: readonly unknown[],
  config: EventEvaluationConfigV2
): Promise<ScoringOutcome> {
  const category = config.categories[participant.category];
  if (!category) {
    return scoringFailure(
      `category "${participant.category}" is not defined in this event's config`
    );
  }

  const decodedScores: RawEvaluationScoreDoc[] = [];
  let scoreError: string | null = null;
  for (const rawDocument of scoreDocs) {
    const decoded = decodeEvaluationScoreDoc(rawDocument);
    if (!decoded.ok) {
      if (!decoded.participantId || decoded.participantId === participant.id) {
        scoreError = decoded.error;
        break;
      }
      continue;
    }
    if (decoded.value.participantId === participant.id) {
      decodedScores.push(decoded.value);
    }
  }

  const decodedAdjustments: RawJuryEvaluationInputsDoc[] = [];
  let adjustmentError: string | null = null;
  if (scoreError === null) {
    for (const rawDocument of adjustmentDocs) {
      const decoded = decodeJuryEvaluationInputsDoc(rawDocument);
      if (!decoded.ok) {
        if (!decoded.participantId || decoded.participantId === participant.id) {
          adjustmentError = decoded.error;
          break;
        }
        continue;
      }
      if (decoded.value.participantId === participant.id) {
        decodedAdjustments.push(decoded.value);
      }
    }
  }

  const assignmentHash =
    scoreError === null &&
    adjustmentError === null &&
    (decodedScores.length > 0 || decodedAdjustments.length > 0)
      ? await computeAssignmentHash(
          participant.id,
          participant.category,
          participant.assignedQuestions
        )
      : "";

  return scoreDecodedParticipant(
    participant,
    decodedScores,
    decodedAdjustments,
    config,
    assignmentHash,
    scoreError,
    adjustmentError
  );
}

export interface SnapshotDocLike {
  readonly id: string;
  data(): unknown;
}

export interface SnapshotDocChangeLike {
  readonly type: "added" | "modified" | "removed";
  readonly doc: SnapshotDocLike;
}

export interface SnapshotLike {
  readonly docs: readonly SnapshotDocLike[];
  docChanges?: () => readonly SnapshotDocChangeLike[];
}

type IndexedDocMeta =
  | { kind: "global-invalid" }
  | { kind: "participant-invalid"; participantId: string }
  | { kind: "valid"; participantId: string };

class DecodedCollectionIndex<T extends { participantId: string }> {
  ready = false;
  private lastSnapshot: SnapshotLike | null = null;
  private readonly decode: (data: unknown) => DecodeResult<T>;
  private readonly docMeta = new Map<string, IndexedDocMeta>();
  readonly globalErrors = new Map<string, string>();
  readonly invalidByParticipant = new Map<string, Map<string, string>>();
  readonly validByParticipant = new Map<string, Map<string, T>>();

  constructor(decode: (data: unknown) => DecodeResult<T>) {
    this.decode = decode;
  }

  private removeDoc(
    docId: string,
    dirtyParticipants: Set<string>,
    markAllDirty: () => void
  ): void {
    const prev = this.docMeta.get(docId);
    if (!prev) return;
    this.docMeta.delete(docId);

    if (prev.kind === "global-invalid") {
      this.globalErrors.delete(docId);
      markAllDirty();
      return;
    }

    if (prev.kind === "participant-invalid") {
      const bucket = this.invalidByParticipant.get(prev.participantId);
      if (bucket) {
        bucket.delete(docId);
        if (bucket.size === 0) this.invalidByParticipant.delete(prev.participantId);
      }
      dirtyParticipants.add(prev.participantId);
      return;
    }

    const bucket = this.validByParticipant.get(prev.participantId);
    if (bucket) {
      bucket.delete(docId);
      if (bucket.size === 0) this.validByParticipant.delete(prev.participantId);
    }
    dirtyParticipants.add(prev.participantId);
  }

  private upsertDoc(
    docId: string,
    rawData: unknown,
    dirtyParticipants: Set<string>,
    markAllDirty: () => void
  ): void {
    this.removeDoc(docId, dirtyParticipants, markAllDirty);
    const decoded = this.decode(rawData);
    if (!decoded.ok) {
      if (!decoded.participantId) {
        this.globalErrors.set(docId, decoded.error);
        this.docMeta.set(docId, { kind: "global-invalid" });
        markAllDirty();
        return;
      }
      let bucket = this.invalidByParticipant.get(decoded.participantId);
      if (!bucket) {
        bucket = new Map();
        this.invalidByParticipant.set(decoded.participantId, bucket);
      }
      bucket.set(docId, decoded.error);
      this.docMeta.set(docId, {
        kind: "participant-invalid",
        participantId: decoded.participantId,
      });
      dirtyParticipants.add(decoded.participantId);
      return;
    }

    const pid = decoded.value.participantId;
    let bucket = this.validByParticipant.get(pid);
    if (!bucket) {
      bucket = new Map();
      this.validByParticipant.set(pid, bucket);
    }
    bucket.set(docId, decoded.value);
    this.docMeta.set(docId, { kind: "valid", participantId: pid });
    dirtyParticipants.add(pid);
  }

  applySnapshot(
    snapshot: SnapshotLike,
    dirtyParticipants: Set<string>,
    markAllDirty: () => void,
    forceFullSync = false
  ): boolean {
    if (snapshot === this.lastSnapshot) return false;
    this.lastSnapshot = snapshot;

    if (!forceFullSync && this.ready && typeof snapshot.docChanges === "function") {
      const changes = snapshot.docChanges();
      if (changes.length === 0) return false;
      for (const change of changes) {
        if (change.type === "removed") {
          this.removeDoc(change.doc.id, dirtyParticipants, markAllDirty);
        } else {
          this.upsertDoc(change.doc.id, change.doc.data(), dirtyParticipants, markAllDirty);
        }
      }
      return true;
    }

    const seen = new Set<string>();
    for (const docSnap of snapshot.docs) {
      seen.add(docSnap.id);
      this.upsertDoc(docSnap.id, docSnap.data(), dirtyParticipants, markAllDirty);
    }
    for (const existingId of this.docMeta.keys()) {
      if (!seen.has(existingId)) {
        this.removeDoc(existingId, dirtyParticipants, markAllDirty);
      }
    }
    this.ready = true;
    return true;
  }

  firstErrorFor(participantId: string): string | null {
    const global = this.globalErrors.values().next();
    if (!global.done) return global.value;
    const local = this.invalidByParticipant.get(participantId)?.values().next();
    return local && !local.done ? local.value : null;
  }

  validDocsFor(participantId: string): RawEvaluationScoreDoc[] | RawJuryEvaluationInputsDoc[] {
    const bucket = this.validByParticipant.get(participantId);
    return bucket ? ([...bucket.values()] as never) : [];
  }

  reset(): void {
    this.ready = false;
    this.lastSnapshot = null;
    this.docMeta.clear();
    this.globalErrors.clear();
    this.invalidByParticipant.clear();
    this.validByParticipant.clear();
  }
}

function sameNumbers(a: readonly number[] | undefined, b: readonly number[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function assignmentCacheKey(participant: Participant): string {
  return `${participant.id}\0${participant.category}\0${participant.assignedQuestions.join(",")}`;
}

/**
 * Keeps marks and results per participant, so that a changed document only
 * rescores the participant it belongs to.
 */
export class IncrementalScoringStore {
  readonly eventId: string;
  private participantsReady = false;
  private lastParticipantsSnapshot: SnapshotLike | null = null;
  private participantOrder: string[] = [];
  private readonly participantsById = new Map<string, Participant>();
  private readonly scoredById = new Map<string, ParticipantWithScores>();
  private readonly scores = new DecodedCollectionIndex(decodeEvaluationScoreDoc);
  private readonly adjustments = new DecodedCollectionIndex(decodeJuryEvaluationInputsDoc);
  private readonly assignmentHashes = new Map<string, string>();
  private readonly dirtyParticipants = new Set<string>();
  private allDirty = true;
  private config: EventEvaluationConfigV2 | null = null;
  private version = 0;
  private lastOutput: ParticipantWithScores[] | null = null;

  constructor(eventId: string) {
    this.eventId = eventId;
  }

  private markAllDirty = () => {
    this.allDirty = true;
  };

  setConfig(config: EventEvaluationConfigV2 | null): boolean {
    if (this.config === config) return false;
    this.config = config;
    this.allDirty = true;
    return true;
  }

  applyParticipantsSnapshot(snapshot: SnapshotLike, forceFullSync = false): boolean {
    if (snapshot === this.lastParticipantsSnapshot) return false;
    this.lastParticipantsSnapshot = snapshot;

    const nextOrder = snapshot.docs.map((d) => d.id);
    this.participantOrder = nextOrder;

    if (!forceFullSync && this.participantsReady && typeof snapshot.docChanges === "function") {
      const changes = snapshot.docChanges();
      if (changes.length === 0) return false;
      for (const change of changes) {
        if (change.type === "removed") {
          this.participantsById.delete(change.doc.id);
          this.scoredById.delete(change.doc.id);
          this.dirtyParticipants.delete(change.doc.id);
          continue;
        }
        const next = {
          id: change.doc.id,
          ...(change.doc.data() as Record<string, unknown>),
        } as Participant;
        this.upsertParticipant(next);
      }
      return true;
    }

    const seen = new Set<string>();
    for (const docSnap of snapshot.docs) {
      seen.add(docSnap.id);
      const next = {
        id: docSnap.id,
        ...(docSnap.data() as Record<string, unknown>),
      } as Participant;
      this.upsertParticipant(next);
    }
    for (const existingId of this.participantsById.keys()) {
      if (!seen.has(existingId)) {
        this.participantsById.delete(existingId);
        this.scoredById.delete(existingId);
        this.dirtyParticipants.delete(existingId);
      }
    }
    this.participantsReady = true;
    return true;
  }

  private upsertParticipant(next: Participant): void {
    const prev = this.participantsById.get(next.id);
    this.participantsById.set(next.id, next);

    const scoringInputsChanged =
      !prev ||
      prev.category !== next.category ||
      prev.isDone !== next.isDone ||
      !sameNumbers(prev.assignedQuestions, next.assignedQuestions);

    if (scoringInputsChanged) {
      this.dirtyParticipants.add(next.id);
      return;
    }

    // Nothing that affects the score has changed.
    const existingScored = this.scoredById.get(next.id);
    if (existingScored) {
      this.scoredById.set(next.id, {
        ...next,
        finalScore: existingScored.finalScore,
        juryResults: existingScored.juryResults,
        juryIds: existingScored.juryIds,
        ...(existingScored.scoringError !== undefined
          ? { scoringError: existingScored.scoringError }
          : {}),
      });
    } else {
      this.dirtyParticipants.add(next.id);
    }
  }

  applyScoresSnapshot(snapshot: SnapshotLike, forceFullSync = false): boolean {
    return this.scores.applySnapshot(
      snapshot,
      this.dirtyParticipants,
      this.markAllDirty,
      forceFullSync
    );
  }

  applyAdjustmentsSnapshot(snapshot: SnapshotLike, forceFullSync = false): boolean {
    return this.adjustments.applySnapshot(
      snapshot,
      this.dirtyParticipants,
      this.markAllDirty,
      forceFullSync
    );
  }

  isReady(): boolean {
    return this.participantsReady && this.scores.ready && this.adjustments.ready;
  }

  /**
   * For when a listener closes: the next one must not be combined with what
   * this one left behind.
   */
  resetParticipants(): void {
    this.participantsReady = false;
    this.lastParticipantsSnapshot = null;
    this.participantOrder = [];
    this.participantsById.clear();
    this.scoredById.clear();
    this.dirtyParticipants.clear();
    this.allDirty = true;
    this.lastOutput = null;
    this.version++;
  }

  resetScores(): void {
    this.scores.reset();
    this.scoredById.clear();
    this.dirtyParticipants.clear();
    this.allDirty = true;
    this.lastOutput = null;
    this.version++;
  }

  resetAdjustments(): void {
    this.adjustments.reset();
    this.scoredById.clear();
    this.dirtyParticipants.clear();
    this.allDirty = true;
    this.lastOutput = null;
    this.version++;
  }

  /** Also stops a computation that is still running. */
  dispose(): void {
    this.version++;
    this.lastOutput = null;
  }

  getLatestOutput(): ParticipantWithScores[] | null {
    return this.lastOutput;
  }

  /**
   * The participants, the unchanged ones as the same objects. Null when one of
   * the collections or the config is not there yet, or when a newer computation
   * has taken over.
   */
  async compute(): Promise<ParticipantWithScores[] | null> {
    const config = this.config;
    if (!this.isReady() || !config) return null;

    const myVersion = ++this.version;

    const idsToCheck = this.allDirty
      ? this.participantOrder
      : [...this.dirtyParticipants];
    const missingHashes: Array<{ key: string; participant: Participant }> = [];
    for (const id of idsToCheck) {
      const participant = this.participantsById.get(id);
      if (!participant) continue;
      if (!config.categories[participant.category]) continue;
      if (
        this.scores.firstErrorFor(id) !== null ||
        this.adjustments.firstErrorFor(id) !== null
      ) {
        continue;
      }
      const hasScores = (this.scores.validByParticipant.get(id)?.size ?? 0) > 0;
      const hasAdjustments =
        (this.adjustments.validByParticipant.get(id)?.size ?? 0) > 0;
      if (!hasScores && !hasAdjustments) continue;

      const key = assignmentCacheKey(participant);
      if (!this.assignmentHashes.has(key)) {
        missingHashes.push({ key, participant });
      }
    }

    if (missingHashes.length > 0) {
      const computed = await Promise.all(
        missingHashes.map(async ({ key, participant }) => ({
          key,
          hash: await computeAssignmentHash(
            participant.id,
            participant.category,
            participant.assignedQuestions
          ),
        }))
      );
      for (const entry of computed) {
        this.assignmentHashes.set(entry.key, entry.hash);
      }
      if (this.version !== myVersion) return null;
    }

    const idsToScore = this.allDirty
      ? this.participantOrder
      : [...this.dirtyParticipants];
    this.allDirty = false;
    this.dirtyParticipants.clear();

    for (const id of idsToScore) {
      const participant = this.participantsById.get(id);
      if (!participant) continue;
      const outcome = this.scoreOne(participant, config);
      this.scoredById.set(id, { ...participant, ...outcome });
    }

    const output = this.participantOrder.map((id) => this.scoredById.get(id)!);
    this.lastOutput = output;
    return output;
  }

  private scoreOne(
    participant: Participant,
    config: EventEvaluationConfigV2
  ): ScoringOutcome {
    const scoreError = this.scores.firstErrorFor(participant.id);
    const adjustmentError = this.adjustments.firstErrorFor(participant.id);
    const scoreDocs = this.scores.validDocsFor(participant.id) as RawEvaluationScoreDoc[];
    const adjustmentDocs = this.adjustments.validDocsFor(
      participant.id
    ) as RawJuryEvaluationInputsDoc[];

    const hash =
      scoreError === null &&
      adjustmentError === null &&
      (scoreDocs.length > 0 || adjustmentDocs.length > 0)
        ? (this.assignmentHashes.get(assignmentCacheKey(participant)) ?? "")
        : "";

    return scoreDecodedParticipant(
      participant,
      scoreDocs,
      adjustmentDocs,
      config,
      hash,
      scoreError,
      adjustmentError
    );
  }
}
