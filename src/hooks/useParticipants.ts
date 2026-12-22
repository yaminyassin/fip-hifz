import { useEffect, useState } from "react";
import { useEvent } from "@/contexts/EventContext";
import { scoreParticipants, type ParticipantWithScores } from "@/evaluation/participantScoring";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

/** Everybody, with the score that follows from the marks stored right now. */
export const useParticipants = () => {
  const { currentEvent, evaluationConfig } = useEvent();
  const participants = useLive(currentEvent ? liveSources.participants(currentEvent) : null);
  const scores = useLive(currentEvent ? liveSources.evaluationScores(currentEvent) : null);
  const inputs = useLive(currentEvent ? liveSources.juryEvaluationInputs(currentEvent) : null);

  const [scored, setScored] = useState<{
    eventId: string;
    participants: ParticipantWithScores[];
  } | null>(null);

  useEffect(() => {
    if (!currentEvent || !evaluationConfig) return;
    if (!participants.data || !scores.data || !inputs.data) return;

    let isOutdated = false;
    void scoreParticipants(participants.data, scores.data, inputs.data, evaluationConfig).then(
      (result) => {
        if (!isOutdated) setScored({ eventId: currentEvent, participants: result });
      }
    );
    return () => {
      isOutdated = true;
    };
  }, [currentEvent, evaluationConfig, participants.data, scores.data, inputs.data]);

  const data = scored?.eventId === currentEvent ? scored.participants : undefined;
  const hasFailed = [participants, scores, inputs].some(({ error }) => error !== null);
  return { data, isLoading: currentEvent !== null && data === undefined && !hasFailed };
};
