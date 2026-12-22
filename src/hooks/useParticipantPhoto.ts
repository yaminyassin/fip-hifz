import { useQueryClient } from "@tanstack/react-query";
import { doc, type DocumentSnapshot } from "firebase/firestore";
import { useEvent } from "@/contexts/EventContext";
import { firestore } from "@/lib/firebase";
import { PARTICIPANT_PHOTOS_COLLECTION } from "@/lib/photo";
import type { Participant } from "@/models/models";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { liveQueries } from "./liveQueries";
import { useFirestoreListener } from "./useFirestoreListener";
import { useLiveQuery } from "./useLiveQuery";

type PhotoCarrier = Pick<Participant, "id" | "photo" | "hasPhoto">;

/**
 * Older events have the photo on the participant itself. Otherwise it is a
 * document of its own, so that a change of `activeQuestion` does not download
 * it again.
 */
export function useParticipantPhoto(participant: PhotoCarrier | null | undefined) {
  const queryClient = useQueryClient();
  const { currentEvent } = useEvent();

  const inlinePhoto = participant?.photo?.trim() || null;
  const shouldFetchExternal =
    Boolean(currentEvent) &&
    Boolean(participant) &&
    inlinePhoto === null &&
    participant?.hasPhoto === true;

  const participantId = participant?.id ?? null;
  const storedPhoto = liveQueries.participantPhoto(currentEvent, participantId);

  useFirestoreListener<DocumentSnapshot>({
    key: shouldFetchExternal
      ? `participant-photo-${currentEvent}-${participantId}`
      : null,
    eventId: currentEvent,
    target: () =>
      doc(
        firestore,
        getEventCollectionPath(currentEvent!, PARTICIPANT_PHOTOS_COLLECTION),
        participantId!
      ),
    onData: (snapshot) => {
      const raw = snapshot.exists() ? snapshot.data()?.photo : null;
      const photo = typeof raw === "string" && raw.trim().length > 0 ? raw : null;
      queryClient.setQueryData(storedPhoto.queryKey, photo);
    },
    onError: (error) => {
      console.error("Error loading participant photo:", error);
      queryClient.setQueryData(storedPhoto.queryKey, null);
    },
  });

  const { data: externalPhoto, isLoading: isLoadingExternal } = useLiveQuery(storedPhoto);

  if (!participant) {
    return { photo: null, isLoading: false };
  }
  if (inlinePhoto !== null) {
    return { photo: inlinePhoto, isLoading: false };
  }
  if (!shouldFetchExternal) {
    return { photo: null, isLoading: false };
  }
  return {
    photo: externalPhoto ?? null,
    isLoading: isLoadingExternal,
  };
}
