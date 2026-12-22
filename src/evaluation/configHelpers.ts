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

export function mergeQuestionValues(
  config: EventEvaluationConfigV2,
  stored: QuestionValueMap | undefined
): QuestionValueMap {
  const defaults = buildDefaultQuestionValues(config);
  if (!stored) return defaults;
  const merged: Record<string, Record<string, number>> = {};
  for (const sectionId of Object.keys(defaults)) {
    merged[sectionId] = { ...defaults[sectionId], ...stored[sectionId] };
  }
  return merged;
}

export function mergeAdjustmentValues(
  config: EventEvaluationConfigV2,
  stored: AdjustmentValueMap | undefined
): AdjustmentValueMap {
  const defaults = buildDefaultAdjustmentValues(config);
  if (!stored) return defaults;
  const merged: Record<string, Record<string, number>> = {};
  for (const adjustmentId of Object.keys(defaults)) {
    merged[adjustmentId] = { ...defaults[adjustmentId], ...stored[adjustmentId] };
  }
  return merged;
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

export function pickRandomPageFromSlot(
  slot: CategoryQuestionSlot,
  excludedPages: readonly number[] = []
): number {
  const { startPage, endPage } = slot.pageRange;
  const excluded = new Set(excludedPages);

  const availablePages: number[] = [];
  for (let page = startPage; page <= endPage; page++) {
    if (!excluded.has(page)) availablePages.push(page);
  }

  if (availablePages.length === 0) {
    console.warn(
      `All pages in range ${startPage}-${endPage} are excluded; reusing a random page from the full range.`
    );
    return startPage + Math.floor(Math.random() * (endPage - startPage + 1));
  }

  return availablePages[Math.floor(Math.random() * availablePages.length)];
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
