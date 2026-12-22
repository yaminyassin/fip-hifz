import type { Participant } from "@/models/models";

type Scheduled = Pick<Participant, "scheduled">;

const UNSCHEDULED = "Unscheduled";

export function scheduleOf(participant: Scheduled): string {
  return participant.scheduled || UNSCHEDULED;
}

/** Numbers in numeric order, then text, then "Unscheduled". */
function compareSchedules(a: string, b: string): number {
  if (a === UNSCHEDULED) return 1;
  if (b === UNSCHEDULED) return -1;
  const byNumber = parseInt(a) - parseInt(b);
  return Number.isNaN(byNumber) ? a.localeCompare(b) : byNumber;
}

/** The schedules in use, in order, each with its participants. */
export function groupBySchedule<T extends Scheduled>(participants: readonly T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const participant of participants) {
    const schedule = scheduleOf(participant);
    const group = groups.get(schedule);
    if (group) group.push(participant);
    else groups.set(schedule, [participant]);
  }
  return [...groups].sort(([a], [b]) => compareSchedules(a, b));
}
