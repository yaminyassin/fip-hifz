import type { WorkBook } from "xlsx";
import { orderedEntries } from "@/evaluation/configHelpers";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";
import type { ParticipantWithScores } from "@/hooks/useParticipants";
import {
  averageAdjustmentTotal,
  averageSectionImpacts,
  compareByScoreDescending,
  countExpectedJuries,
  isRanked,
  sectionAchievement,
} from "@/lib/participantScores";
import { scheduleOf } from "@/lib/schedule";

type XlsxModule = typeof import("xlsx");
type Row = Record<string, string | number>;

export interface ParticipantsExport {
  config: EventEvaluationConfigV2;
  participants: readonly ParticipantWithScores[];
  /** Export only what these juries scored; empty exports every jury. */
  onlyJuries: readonly string[];
  juryNames: ReadonlyMap<string, string>;
  activeJuryIds: readonly string[];
}

const points = (value: number) => `${value.toFixed(2)} pts`;

/** Only a finished participant that every selected jury evaluated completely
 * keeps a score, recomputed from just those juries, so the export never
 * disagrees with what it is actually reporting on. */
function restrictToJuries(
  participant: ParticipantWithScores,
  juryIds: readonly string[]
): ParticipantWithScores {
  if (!juryIds.every((id) => participant.juryResults[id])) {
    return { ...participant, finalScore: -1, juryResults: {}, juryIds: [] };
  }
  const total = juryIds.reduce((sum, id) => sum + participant.juryResults[id].juryFinal, 0);
  return {
    ...participant,
    // Not ranked yet, whoever has scored already: the same as without a filter.
    finalScore: participant.isDone ? total / juryIds.length : -1,
    juryIds: [...juryIds].sort(),
    juryResults: Object.fromEntries(juryIds.map((id) => [id, participant.juryResults[id]])),
  };
}

/** Excel refuses some characters, more than 31 of them, and a name used twice. */
function sheetName(workbook: WorkBook, wanted: string): string {
  const base = wanted.replace(/[[\]:*?/\\]/g, " ").trim() || "Jury";
  const taken = new Set(workbook.SheetNames.map((name) => name.toLowerCase()));
  let name = base.slice(0, 31);
  for (let copy = 2; taken.has(name.toLowerCase()); copy++) {
    const suffix = ` (${copy})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  return name;
}

export function buildParticipantsWorkbook(xlsx: XlsxModule, options: ParticipantsExport): WorkBook {
  const { config, onlyJuries, juryNames, activeJuryIds } = options;
  const isJuryFiltered = onlyJuries.length > 0;
  const participants = options.participants
    .map((participant) =>
      isJuryFiltered ? restrictToJuries(participant, onlyJuries) : participant
    )
    .sort(compareByScoreDescending);
  const ranked = participants.filter(isRanked);
  const juryIds = [
    ...new Set(isJuryFiltered ? onlyJuries : participants.flatMap(({ juryIds }) => juryIds)),
  ].sort();
  const expectedJuries = (participant: ParticipantWithScores) =>
    countExpectedJuries(participant, activeJuryIds);
  const isMissingAJury = (participant: ParticipantWithScores) =>
    participant.juryIds.length < expectedJuries(participant);

  const sections = orderedEntries(config.questionTypes);
  const adjustments = orderedEntries(config.participantAdjustments);

  const workbook = xlsx.utils.book_new();
  const addSheet = (name: string, rows: Row[]) =>
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(rows), sheetName(workbook, name));

  addSheet(
    "Summary",
    participants.map((participant, index) => ({
      Rank: index + 1,
      Name: participant.name,
      Age: participant.age,
      Country: participant.country,
      Category: participant.category,
      School: participant.school,
      Scheduled: scheduleOf(participant),
      Status: participant.isDone ? "Complete" : "Pending",
      "Final Score": isRanked(participant) ? points(participant.finalScore) : "-",
      "Juries Counted": participant.juryIds.length,
      "Juries Expected": expectedJuries(participant),
      "All Juries Counted": isMissingAJury(participant) ? "NO" : "YES",
    }))
  );

  addSheet(
    "Detailed Scores",
    ranked.map((participant, index) => {
      const impacts = averageSectionImpacts(config, [participant]);
      const row: Row = {
        Rank: index + 1,
        Name: participant.name,
        Category: participant.category,
        "Final Score": points(participant.finalScore),
      };
      for (const [sectionId, section] of sections) {
        const { cap, achieved, percent } = sectionAchievement(section, impacts[sectionId]);
        row[`${section.label.default} Score`] = `${achieved.toFixed(2)}/${cap}`;
        row[`${section.label.default} %`] = `${percent.toFixed(2)}%`;
      }
      for (const [, adjustment] of adjustments) {
        row[adjustment.label.default] = points(averageAdjustmentTotal(participant));
      }
      row["Juries Counted"] = participant.juryIds.length;
      row["Juries Expected"] = expectedJuries(participant);
      return row;
    })
  );

  for (const juryId of juryIds) {
    const juryName = juryNames.get(juryId) ?? `Jury ${juryId}`;
    const rows = participants.flatMap((participant): Row[] => {
      const result = participant.juryResults[juryId];
      if (!result) return [];
      return [
        {
          Participant: participant.name,
          Category: participant.category,
          Judge: juryName,
          Question: "",
          "Overall Adjustment": result.signedAdjustmentTotal.toFixed(2),
          "Final Score": points(result.juryFinal),
        },
        ...result.questionResults.map((question, index) => ({
          Participant: "",
          Category: "",
          Judge: "",
          Question: `Q${index + 1}`,
          "Overall Adjustment": "",
          "Final Score": points(question.score),
          ...Object.fromEntries(
            sections.map(([sectionId, section]) => [
              section.label.default,
              question.sectionImpacts[sectionId]?.toFixed(2) ?? "0.00",
            ])
          ),
        })),
        {},
      ];
    });
    if (rows.length > 0) addSheet(juryName, rows);
  }

  if (ranked.length === 0) {
    addSheet("Statistics", [{ Metric: "No evaluated participants found", Value: "" }]);
    return workbook;
  }
  const total = ranked.reduce((sum, { finalScore }) => sum + finalScore, 0);
  addSheet("Statistics", [
    { Metric: "Total Participants", Value: participants.length },
    { Metric: "Evaluated Participants", Value: ranked.length },
    { Metric: "Pending Participants", Value: participants.length - ranked.length },
    { Metric: "Active Jury Members", Value: juryIds.length },
    { Metric: "Juries Expected Per Participant", Value: Math.max(...ranked.map(expectedJuries)) },
    { Metric: "Participants Missing A Jury", Value: ranked.filter(isMissingAJury).length },
    { Metric: "Jury Filtering Applied", Value: isJuryFiltered ? "Yes" : "No" },
    { Metric: "", Value: "" },
    { Metric: "Average Final Score", Value: points(total / ranked.length) },
    { Metric: "Highest Score", Value: points(ranked[0].finalScore) },
    { Metric: "Lowest Score", Value: points(ranked[ranked.length - 1].finalScore) },
    { Metric: "", Value: "" },
    { Metric: "Jury Members:", Value: "" },
    ...juryIds.map((juryId) => ({
      Metric: `- ${juryNames.get(juryId) ?? juryId}`,
      Value: juryId,
    })),
  ]);
  return workbook;
}

/** Downloads the workbook. The spreadsheet library is only fetched here, by the
 * people who export. */
export async function downloadParticipantsExport(
  fileName: string,
  options: ParticipantsExport
): Promise<void> {
  const xlsx = await import("xlsx");
  xlsx.writeFile(buildParticipantsWorkbook(xlsx, options), fileName);
}
