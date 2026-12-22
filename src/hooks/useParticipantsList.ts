import { useQueryClient } from "@tanstack/react-query";
import { collection, type QuerySnapshot } from "firebase/firestore";
import { useEvent } from "@/contexts/EventContext";
import { firestore } from "@/lib/firebase";
import type { Participant } from "@/models/models";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { liveQueries } from "./liveQueries";
import { useFirestoreListener } from "./useFirestoreListener";
import { useLiveQuery, useReportListenerError } from "./useLiveQuery";

export function participantsListenerKey(eventId: string): string {
  return `participants-${eventId}`;
}

// Every document is converted once, for all components, and again only when it
// has changed.
const parsedSnapshots = new WeakMap<QuerySnapshot, Participant[]>();

function toParticipantList(
  prev: Participant[] | undefined,
  snapshot: QuerySnapshot,
  isFirst: boolean
): Participant[] {
  const cached = parsedSnapshots.get(snapshot);
  if (cached) return cached;

  let next: Participant[];

  if (!isFirst && prev && typeof snapshot.docChanges === "function") {
    const changes = snapshot.docChanges();
    if (changes.length === 0 && prev.length === snapshot.docs.length) {
      parsedSnapshots.set(snapshot, prev);
      return prev;
    }
    const prevById = new Map(prev.map((p) => [p.id, p]));
    const changed = new Map<string, Participant>();
    for (const change of changes) {
      if (change.type !== "removed") {
        changed.set(change.doc.id, {
          id: change.doc.id,
          ...change.doc.data(),
        } as Participant);
      }
    }
    next = snapshot.docs.map(
      (docSnap) =>
        changed.get(docSnap.id) ??
        prevById.get(docSnap.id) ??
        ({ id: docSnap.id, ...docSnap.data() } as Participant)
    );
  } else {
    next = snapshot.docs.map(
      (document) => ({ id: document.id, ...document.data() }) as Participant
    );
  }

  parsedSnapshots.set(snapshot, next);
  return next;
}

/**
 * The participants without their scores. It shares its listener with
 * `useParticipants` and reads no marks.
 */
export function useParticipantsList() {
  const queryClient = useQueryClient();
  const reportListenerError = useReportListenerError();
  const { currentEvent } = useEvent();
  const participantsList = liveQueries.participantsList(currentEvent);

  useFirestoreListener<QuerySnapshot>({
    key: currentEvent && participantsListenerKey(currentEvent),
    eventId: currentEvent,
    target: () =>
      collection(firestore, getEventCollectionPath(currentEvent!, "participants")),
    onData: (snapshot, isFirst) => {
      reportListenerError(currentEvent!, "participants", null);
      const prev = queryClient.getQueryData(participantsList.queryKey);
      const list = toParticipantList(prev, snapshot, isFirst);
      if (list !== prev) queryClient.setQueryData(participantsList.queryKey, list);
    },
    onError: (error) => {
      console.error("Error in participants listener:", error);
      reportListenerError(currentEvent!, "participants", error.message);
    },
  });

  return useLiveQuery(participantsList);
}
