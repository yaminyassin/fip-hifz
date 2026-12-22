import { Timestamp } from "firebase/firestore";
import { computeConfigContentHash, computeScoringFingerprint } from "./configHash";
import { juzToPageMap } from "../lib/quranUtils";
import type {
  CategoryQuestionSlot,
  EventCategoryDefinition,
  EventEvaluationConfigV2,
  ParticipantAdjustmentDefinition,
  QuestionOverrideRule,
  QuestionTypeDefinition,
  ScoredInputDefinition,
  InformationalInputDefinition,
} from "./types";

/**
 * The config of the Ahlul Qur'an International Competition in Mozambique, see
 * docs/ahlul-quran-mozambique-event.md.
 *
 * Categories are given as a Juz span and a number of questions. The page ranges
 * are computed from those, so the two cannot disagree.
 *
 * Tajweed has minor mistakes only, as the organizer asked. There is no major
 * mistake with weight 0, because jurors would still see it.
 */

export const AHLUL_QURAN_MOZAMBIQUE_EVENT_ID =
  "ahlul-quran-international-competition---mozambique";

export const AHLUL_QURAN_MOZAMBIQUE_CONFIG_VERSION =
  "ahlul-quran-mozambique-v1";

interface CategorySpec {
  id: string;
  label: string;
  /** Inclusive Juz span, as written on the organizer's sheet. */
  juz: { start: number; end: number };
  questionCount: number;
}

/** The organizer's sheet, verbatim. "(n Q)" is the question count. */
const CATEGORY_SPECS: readonly CategorySpec[] = [
  { id: "A1", label: "A1 — 1 Juz (Juz Amma)", juz: { start: 30, end: 30 }, questionCount: 2 },
  { id: "A2", label: "A2 — 1 Juz (Alif Lam Mim)", juz: { start: 1, end: 1 }, questionCount: 2 },
  { id: "B1", label: "B1 — First 5 Juz", juz: { start: 1, end: 5 }, questionCount: 2 },
  { id: "B2", label: "B2 — Last 5 Juz", juz: { start: 26, end: 30 }, questionCount: 2 },
  { id: "C1", label: "C1 — First 15 Juz", juz: { start: 1, end: 15 }, questionCount: 3 },
  { id: "C2", label: "C2 — Last 15 Juz", juz: { start: 16, end: 30 }, questionCount: 3 },
  { id: "D", label: "D — Full Qur'an", juz: { start: 1, end: 30 }, questionCount: 3 },
];

/** Only whole Juz: `juzToPageMap` also has a 2.5, which overlaps Juz 3. */
const INTEGER_JUZ = Object.entries(juzToPageMap)
  .map(([juz, range]) => ({ juz: Number(juz), ...range }))
  .filter((entry) => Number.isInteger(entry.juz))
  .sort((a, b) => a.juz - b.juz);

function pagesForJuzSpan(start: number, end: number): {
  startPage: number;
  endPage: number;
} {
  const first = INTEGER_JUZ.find((entry) => entry.juz === start);
  const last = INTEGER_JUZ.find((entry) => entry.juz === end);
  if (!first || !last) {
    throw new Error(`No page range for Juz span ${start}-${end}`);
  }
  return { startPage: first.start, endPage: last.end };
}

function juzForPage(page: number): number {
  const entry = INTEGER_JUZ.find((e) => page >= e.start && page <= e.end);
  if (!entry) throw new Error(`Page ${page} is outside the Juz map`);
  return entry.juz;
}

/**
 * Consecutive slots of `floor(total / count)` pages; the last one takes the
 * remainder. This gives every category split in
 * docs/migrations/phase-1-evaluation-model.md.
 */
export function splitIntoSlots(
  startPage: number,
  endPage: number,
  count: number
): CategoryQuestionSlot[] {
  const totalPages = endPage - startPage + 1;
  const perSlot = Math.floor(totalPages / count);
  const slots: CategoryQuestionSlot[] = [];

  let cursor = startPage;
  for (let index = 0; index < count; index++) {
    const isLast = index === count - 1;
    const slotEnd = isLast ? endPage : cursor + perSlot - 1;
    slots.push({
      questionNumber: index + 1,
      pageRange: { startPage: cursor, endPage: slotEnd },
      // For display only; `pageRange` decides.
      sourceJuzRange: { start: juzForPage(cursor), end: juzForPage(slotEnd) },
    });
    cursor = slotEnd + 1;
  }

  return slots;
}

function buildCategory(spec: CategorySpec, order: number): EventCategoryDefinition {
  const { startPage, endPage } = pagesForJuzSpan(spec.juz.start, spec.juz.end);
  return {
    id: spec.id,
    label: { default: spec.label },
    order,
    questionCount: spec.questionCount,
    questionSlots: splitIntoSlots(startPage, endPage, spec.questionCount),
    // No `assetRef`: the artwork in src/assets/categories is of the Lisbon
    // event, where the same letters mean other Juz (its A2 card reads "5 AJZA
    // (26-30)"). Set it once there is artwork for this event.
  };
}

const categories: Record<string, EventCategoryDefinition> = Object.fromEntries(
  CATEGORY_SPECS.map((spec, index) => [spec.id, buildCategory(spec, index + 1)])
);

export const AHLUL_QURAN_MOZAMBIQUE_CATEGORY_IDS: readonly string[] =
  CATEGORY_SPECS.map((spec) => spec.id);

const counter = (
  id: string,
  order: number,
  label: string,
  perInputWeight: number
): ScoredInputDefinition => ({
  id,
  label: { default: label },
  order,
  control: "integerCounter",
  min: 0,
  max: 10,
  step: 1,
  role: "scored",
  perInputWeight,
});

const informational = (
  id: string,
  order: number,
  label: string
): InformationalInputDefinition => ({
  id,
  label: { default: label },
  order,
  control: "integerCounter",
  min: 0,
  max: 10,
  step: 1,
  role: "informational",
});

/**
 * Jurors see these labels. The wording is that of the app's own translations.
 */
const questionTypes: Record<string, QuestionTypeDefinition> = {
  hifdh: {
    id: "hifdh",
    label: { default: "Memorisation (الحفظ)" },
    order: 1,
    operation: "subtract",
    perSectionDeductionCap: 50,
    inputCount: 3,
    inputs: [
      counter("judge_correction", 1, "Judge correction (فتح)", 3),
      counter("self_correction", 2, "Self correction (تنبيه)", 2),
      informational("stuck", 3, "Times stuck"),
    ],
  },
  tajweed: {
    id: "tajweed",
    label: { default: "Qur'anic rules (التجويد)" },
    order: 2,
    operation: "subtract",
    perSectionDeductionCap: 30,
    inputCount: 1,
    inputs: [counter("minor", 1, "Minor mistake (اللحن الخفي)", 1)],
  },
  waqf: {
    id: "waqf",
    label: { default: "Stopping and starting (الوقف و الإبتداء)" },
    order: 3,
    operation: "subtract",
    perSectionDeductionCap: 10,
    inputCount: 2,
    inputs: [
      counter("waqf_ibtida_incorrect", 1, "Incorrect pause/start", 0.3),
      counter("waqf_ibtida_meaning", 2, "Alters meaning", 0.7),
    ],
  },
  husn_al_ada: {
    id: "husn_al_ada",
    label: { default: "Husn al-Adā' (Performance)" },
    order: 4,
    operation: "subtract",
    perSectionDeductionCap: 10,
    inputCount: 1,
    inputs: [counter("mistakes", 1, "Fluency/Performance Mistakes", 1)],
  },
};

const overrideRules: readonly QuestionOverrideRule[] = [
  {
    id: "hifdh-judge-correction-void",
    priority: 1,
    when: {
      kind: "all",
      conditions: [
        {
          input: { questionTypeId: "hifdh", inputId: "judge_correction" },
          operator: "gte",
          value: 3,
        },
      ],
    },
    action: { kind: "voidQuestion" },
  },
];

const participantAdjustments: Record<string, ParticipantAdjustmentDefinition> = {
  overall_bonus: {
    id: "overall_bonus",
    label: { default: "Bonus marks (الدرجات الإضافية)" },
    order: 1,
    scope: "participantJury",
    operation: "add",
    additionCap: 5,
    inputCount: 1,
    inputs: [
      {
        id: "bonus",
        label: { default: "Overall Bonus" },
        order: 1,
        control: "slider",
        min: 0,
        max: 5,
        step: 1,
        role: "scored",
        perInputWeight: 1,
      },
    ],
  },
};

const scoringSection = {
  baseScorePerQuestion: 100,
  // Every question type subtracts, so a question can never exceed the base.
  questionBounds: { min: 0, max: 100 },
  // Headroom above questionBounds.max for the additive overall bonus (cap 5).
  finalBounds: { min: 0, max: 105 },
  missingQuestionPolicy: "incompleteEvaluation" as const,
  outputDecimals: 2 as const,
  rounding: "ecmascript-math-round" as const,
};

/** `provisionedAt` is not part of the hashes. */
export async function buildAhlulQuranMozambiqueConfig(
  provisionedAt: Timestamp
): Promise<EventEvaluationConfigV2> {
  const scoringFingerprint = await computeScoringFingerprint({
    scoring: scoringSection,
    categories,
    questionTypes,
    overrideRules,
    participantAdjustments,
  });

  const withoutHash = {
    schemaVersion: 2 as const,
    configVersion: AHLUL_QURAN_MOZAMBIQUE_CONFIG_VERSION,
    scoringFingerprint,
    algorithmVersion: "jury-first-v2" as const,
    scoring: scoringSection,
    categories,
    questionTypes,
    overrideRules,
    participantAdjustments,
  };

  const contentHash = await computeConfigContentHash(withoutHash);

  return { ...withoutHash, contentHash, provisionedAt };
}
