import { useQueryClient } from "@tanstack/react-query";
import { collection, query, where, type QuerySnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import type { Participant } from "@/models/models";
import { useEvent } from "@/contexts/EventContext";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { liveQueries } from "./liveQueries";
import { useFirestoreListener } from "./useFirestoreListener";
import { useLiveQuery, useReportListenerError } from "./useLiveQuery";

/**
 * The jury and audience screens all depend on this one listener. Its error goes
 * to `useListenerError`, which they show in their own layout.
 */
export const useActiveParticipant = () => {
  const queryClient = useQueryClient();
  const reportListenerError = useReportListenerError();
  const { currentEvent } = useEvent();
  const activeParticipant = liveQueries.activeParticipant(currentEvent);

  useFirestoreListener<QuerySnapshot>({
    key: currentEvent && `activeParticipant-${currentEvent}`,
    eventId: currentEvent,
    target: () =>
      query(
        collection(firestore, getEventCollectionPath(currentEvent!, "participants")),
        where("isActive", "==", true)
      ),
    onData: (snapshot) => {
      reportListenerError(currentEvent!, "activeParticipant", null);
      const active = snapshot.docs.at(0);
      queryClient.setQueryData(
        activeParticipant.queryKey,
        active ? ({ id: active.id, ...active.data() } as Participant) : null
      );
    },
    onError: (error) => {
      console.error("Error fetching active participant:", error);
      reportListenerError(currentEvent!, "activeParticipant", error.message);
    },
  });

  return useLiveQuery(activeParticipant);
};
