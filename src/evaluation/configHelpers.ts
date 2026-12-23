import { scoreQuestion, type AdjustmentValueMap, type QuestionValueMap } from "./scoringEngine";
import { canonicalStringify, sha256Hex } from "./configHash";
import type { Participant } from "../models/models";
import type {
  CategoryQuestionSlot,
  EvaluationScoreV2,
  EventCategoryDefinition,
  EventEvaluationConfigV2,
  JuryEvaluationInputsV2,
} from "./types";

export function buildDefaultQuestionValues(
  config: EventEvaluationConfigV2
): QuestionValueMap {
  const sections: Record<string, Record<string, number>> = {};
  for (const section of Object.values(config.questionTypes)) {
    const inputs: Record<string, number> = {};
    for (const input of section.inputs) {
      inputs[input.id] = input.min;
    }
    sections[section.id] = inputs;
  }
  return sections;
}

export function buildDefaultAdjustmentValues(
  config: EventEvaluationConfigV2
): AdjustmentValueMap {
  const adjustments: Record<string, Record<string, number>> = {};
  for (const adjustment of Object.values(config.participantAdjustments)) {
    const inputs: Record<string, number> = {};
    for (const input of adjustment.inputs) {
      inputs[input.id] = input.min;
    }
    adjustments[adjustment.id] = inputs;
  }
  return adjustments;
}

type NestedValues = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** Exactly the inputs of `defaults`, with the stored value where there is one.
 * An input the config does not have would make the next save invalid. */
function withStoredValues(defaults: NestedValues, stored: NestedValues | undefined): NestedValues {
  return Object.fromEntries(
    Object.entries(defaults).map(([groupId, inputs]) => [
      groupId,
      Object.fromEntries(
        Object.entries(inputs).map(([inputId, value]) => [
          inputId,
          stored?.[groupId]?.[inputId] ?? value,
        ])
      ),
    ])
  );
}

export function mergeQuestionValues(
  config: EventEvaluationConfigV2,
  stored: QuestionValueMap | undefined
): QuestionValueMap {
  return withStoredValues(buildDefaultQuestionValues(config), stored);
}

export function mergeAdjustmentValues(
  config: EventEvaluationConfigV2,
  stored: AdjustmentValueMap | undefined
): AdjustmentValueMap {
  return withStoredValues(buildDefaultAdjustmentValues(config), stored);
}

export function questionWouldVoid(
  config: EventEvaluationConfigV2,
  values: QuestionValueMap
): boolean {
  const result = scoreQuestion(config, values);
  if (!result.ok || result.value.terminalRuleId === null) return false;
  return ruleIsVoid(config, result.value.terminalRuleId);
}

export function ruleIsVoid(
  config: EventEvaluationConfigV2,
  terminalRuleId: string | null
): boolean {
  if (terminalRuleId === null) return false;
  const rule = config.overrideRules.find((r) => r.id === terminalRuleId);
  return rule?.action.kind === "voidQuestion";
}

export function orderedEntries<T extends { order: number }>(
  record: Readonly<Record<string, T>>
): Array<[string, T]> {
  return Object.entries(record).sort(([, a], [, b]) => a.order - b.order);
}

export async function computeAssignmentHash(
  participantId: string,
  categoryId: string,
  assignedQuestions: readonly number[]
): Promise<string> {
  return sha256Hex(
    canonicalStringify({ participantId, categoryId, assignedQuestions })
  );
}

/**
 * Whether a stored document belongs to the evaluation being scored now: this
 * participant and category, this config, and these assigned pages. The ranking
 * ignores anything else, so the jury form must ignore it too — otherwise a
 * juror is told a question is scored when it will not count.
 */
export function hasCurrentProvenance(
  document: Pick<
    EvaluationScoreV2 | JuryEvaluationInputsV2,
    | "participantId"
    | "categoryId"
    | "configVersion"
    | "scoringFingerprint"
    | "algorithmVersion"
    | "assignmentHash"
  >,
  participant: { id: string; category: string },
  config: EventEvaluationConfigV2,
  assignmentHash: string
): boolean {
  return document.participantId === participant.id &&
    document.categoryId === participant.category &&
    document.configVersion === config.configVersion &&
    document.scoringFingerprint === config.scoringFingerprint &&
    document.algorithmVersion === config.algorithmVersion &&
    document.assignmentHash === assignmentHash;
}

/**
 * A page this participant does not have yet, and that nobody had before them
 * for as long as there is one. The app finds a question by its page, so the same
 * page twice for one participant is only for a range with nothing else left.
 */
export function pickRandomPageFromSlot(
  slot: CategoryQuestionSlot,
  usedByOthers: readonly number[] = [],
  usedByParticipant: readonly number[] = []
): number {
  const { startPage, endPage } = slot.pageRange;
  const range = Array.from({ length: endPage - startPage + 1 }, (_, index) => startPage + index);
  const own = range.filter((page) => !usedByParticipant.includes(page));
  const unused = own.filter((page) => !usedByOthers.includes(page));

  if (unused.length === 0) {
    console.warn(`Every page in range ${startPage}-${endPage} has been used; one is drawn again.`);
  }
  const candidates = [unused, own, range].find((pages) => pages.length > 0) ?? range;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function isSameAssignment(
  current: unknown,
  expected: readonly number[] = []
): boolean {
  return Array.isArray(current) && current.length === expected.length &&
    current.every((page, index) => page === expected[index]);
}

export function assignedPages(
  participant: Pick<Participant, "assignedQuestions">,
  category: Pick<EventCategoryDefinition, "questionCount">
): number[] {
  return Array.from(
    { length: category.questionCount },
    (_, index) => participant.assignedQuestions?.[index] ?? 0
  );
}
