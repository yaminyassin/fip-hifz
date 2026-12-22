import { collection, getCountFromServer, getDocsFromServer } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { formatEventName } from "@/lib/formatEventName";
import { getEventCollectionPath } from "@/utils/firebaseUtils";

export interface EventSummary {
  id: string;
  name: string;
}

export async function countParticipants(eventId: string): Promise<number> {
  const participants = collection(firestore, getEventCollectionPath(eventId, "participants"));
  return (await getCountFromServer(participants)).data().count;
}

export async function listEvents(): Promise<EventSummary[]> {
  // Not `getDocs`: without a connection that answers with an empty list.
  const events = await getDocsFromServer(collection(firestore, "events"));
  return events.docs
    .map((event) => ({
      id: event.id,
      name: (event.data().name as string | undefined) || formatEventName(event.id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
