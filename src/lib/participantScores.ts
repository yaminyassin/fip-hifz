import type { EventEvaluationConfigV2, QuestionTypeDefinition } from "@/evaluation/types";
import type { ParticipantWithScores } from "@/evaluation/participantScoring";

type Scored = Pick<ParticipantWithScores, "juryIds" | "juryResults">;

export function isRanked({ finalScore }: Pick<ParticipantWithScores, "finalScore">): boolean {
  return finalScore >= 0;
}

export function compareByScoreDescending(
  a: Pick<ParticipantWithScores, "finalScore">,
  b: Pick<ParticipantWithScores, "finalScore">
): number {
  return b.finalScore - a.finalScore;
}

export function averageSectionImpacts(
  config: EventEvaluationConfigV2,
  participants: readonly Scored[]
): Record<string, number> {
  const questions = participants.flatMap(({ juryIds, juryResults }) =>
    juryIds.flatMap((juryId) => juryResults[juryId]?.questionResults ?? [])
  );
  return Object.fromEntries(
    Object.keys(config.questionTypes).map((sectionId) => {
      const total = questions.reduce(
        (sum, question) => sum + (question.sectionImpacts[sectionId] ?? 0),
        0
      );
      return [sectionId, questions.length > 0 ? total / questions.length : 0];
    })
  );
}

export function averageAdjustmentTotal({ juryIds, juryResults }: Scored): number {
  if (juryIds.length === 0) return 0;
  const total = juryIds.reduce(
    (sum, id) => sum + (juryResults[id]?.signedAdjustmentTotal ?? 0),
    0
  );
  return total / juryIds.length;
}

export function countExpectedJuries(
  { juryIds }: Pick<Scored, "juryIds">,
  activeJuryIds: readonly string[]
): number {
  return activeJuryIds.length === 0 ? 0 : new Set([...activeJuryIds, ...juryIds]).size;
}

export function sectionAchievement(section: QuestionTypeDefinition, impact: number) {
  const isDeduction = section.operation === "subtract";
  const cap = isDeduction ? section.perSectionDeductionCap : section.perSectionAdditionCap;
  const achieved = isDeduction ? cap - impact : impact;
  return { cap, achieved, percent: cap > 0 ? (achieved / cap) * 100 : 100 };
}
