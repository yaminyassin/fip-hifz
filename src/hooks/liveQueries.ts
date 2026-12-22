import { queryOptions, skipToken, type QueryKey } from "@tanstack/react-query";
import type { Jury, Participant } from "@/models/models";
import type { ParticipantWithScores } from "./incrementalScoring";

export type ListenerErrors = Readonly<Record<string, string>>;

const liveQuery = <T>(queryKey: QueryKey) =>
  queryOptions<T>({ queryKey, queryFn: skipToken, staleTime: Infinity });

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
  participants: (eventId: string | null) =>
    liveQuery<ParticipantWithScores[]>(["participants", eventId]),
  participantsList: (eventId: string | null) =>
    liveQuery<Participant[]>(["participantsList", eventId]),
};
