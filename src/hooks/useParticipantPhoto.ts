import { useEvent } from "@/contexts/EventContext";
import type { Participant } from "@/models/models";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

type PhotoCarrier = Pick<Participant, "id" | "photo" | "hasPhoto">;

/**
 * Older events have the photo on the participant itself. Otherwise it is a
 * document of its own, so that a change of `activeQuestion` does not download
 * it again.
 */
export function useParticipantPhoto(participant: PhotoCarrier | null | undefined) {
  const { currentEvent } = useEvent();
  const inlinePhoto = participant?.photo?.trim() || null;
  const isStoredApart = inlinePhoto === null && participant?.hasPhoto === true;
  const { data, isLoading } = useLive(
    currentEvent && participant && isStoredApart
      ? liveSources.participantPhoto(currentEvent, participant.id)
      : null
  );
  return { photo: inlinePhoto ?? data ?? null, isLoading };
}
