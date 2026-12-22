import { queryOptions, skipToken, type QueryKey } from "@tanstack/react-query";
import type { Jury, Participant } from "@/models/models";
import type { ParticipantWithScores } from "./incrementalScoring";

/** The error message of every listener that died, by listener. */
export type ListenerErrors = Readonly<Record<string, string>>;

/** A cache entry that a Firestore listener fills, so there is nothing to fetch. */
const liveQuery = <T>(queryKey: QueryKey) =>
  queryOptions<T>({ queryKey, queryFn: skipToken, staleTime: Infinity });

/** The key and the data type of every live cache entry, for both the listener
 * that writes it and the components that read it. */
export const liveQueries = {
  activeParticipant: (eventId: string | null) =>
    liveQuery<Participant | null>(["activeParticipant", eventId]),
  jury: (eventId: string | null, juryId: string | null) =>
    liveQuery<Jury | null>(["jury", eventId, juryId]),
  juryMembers: (eventId: string | null) => liveQuery<Jury[]>(["juryMembers", eventId]),
  listenerErrors: (eventId: string | null) =>
    liveQuery<ListenerErrors>(["listenerErrors", eventId]),
  participantPhoto: (eventId: string | null, participantId: string | null) =>
    liveQuery<string | null>(["participantPhoto", eventId, participantId]),
  /** With scores: every participant, jury and adjustment document. */
  participants: (eventId: string | null) =>
    liveQuery<ParticipantWithScores[]>(["participants", eventId]),
  /** Without scores: the participant documents only. */
  participantsList: (eventId: string | null) =>
    liveQuery<Participant[]>(["participantsList", eventId]),
};
