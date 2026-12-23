import { collection, getDocsFromServer } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { formatEventName } from "@/lib/formatEventName";

export interface EventSummary {
  id: string;
  name: string;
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
