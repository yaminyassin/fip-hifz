import { useQueryClient } from "@tanstack/react-query";
import { collection, type QuerySnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import type { Jury } from "@/models/models";
import { useEvent } from "@/contexts/EventContext";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { liveQueries } from "./liveQueries";
import { useFirestoreListener } from "./useFirestoreListener";
import { useLiveQuery, useReportListenerError } from "./useLiveQuery";

export const useJuryMembers = () => {
  const queryClient = useQueryClient();
  const reportListenerError = useReportListenerError();
  const { currentEvent } = useEvent();
  const juryMembers = liveQueries.juryMembers(currentEvent);

  useFirestoreListener<QuerySnapshot>({
    key: currentEvent && `jury-members-collection-${currentEvent}`,
    eventId: currentEvent,
    target: () => collection(firestore, getEventCollectionPath(currentEvent!, "jury")),
    onData: (snapshot) => {
      reportListenerError(currentEvent!, "juryMembers", null);
      queryClient.setQueryData(
        juryMembers.queryKey,
        snapshot.docs.map((document) => ({ id: document.id, ...document.data() }) as Jury)
      );
    },
    onError: (error) => {
      console.error("Error fetching jury members:", error);
      reportListenerError(currentEvent!, "juryMembers", error.message);
    },
  });

  return useLiveQuery(juryMembers);
};
