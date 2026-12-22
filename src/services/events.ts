import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  setDoc,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { formatEventName } from "@/lib/formatEventName";
import { getEventCollectionPath } from "@/utils/firebaseUtils";

export interface EventSummary {
  id: string;
  name: string;
  participantCount: number;
}

/** Counted by the server: the participants themselves (photos included) are not
 * downloaded just to be counted. */
async function countParticipants(eventId: string): Promise<number> {
  const participants = collection(firestore, getEventCollectionPath(eventId, "participants"));
  return (await getCountFromServer(participants)).data().count;
}

/** Events were once only a `participants` subcollection. Gives such an event the
 * document it needs to show up in a listing. */
async function ensureEventDocument(eventId: string): Promise<void> {
  const eventRef = doc(firestore, "events", eventId);
  if ((await getDoc(eventRef)).exists()) return;

  const count = await countParticipants(eventId);
  if (count === 0) return;
  await setDoc(eventRef, {
    name: formatEventName(eventId),
    createdAt: new Date(),
    status: "active",
    description: `Competition event with ${count} participants`,
  });
}

export async function listEvents(): Promise<EventSummary[]> {
  await ensureEventDocument("demo-2026").catch((error: unknown) => {
    console.error("Error ensuring the demo event document exists:", error);
  });

  const events = await getDocs(collection(firestore, "events"));
  const summaries = await Promise.all(
    events.docs.map(async (event) => ({
      id: event.id,
      name: (event.data().name as string | undefined) || formatEventName(event.id),
      participantCount: await countParticipants(event.id).catch((error: unknown) => {
        console.error(`Error counting the participants of event ${event.id}:`, error);
        return 0;
      }),
    }))
  );
  return summaries.sort((a, b) => a.name.localeCompare(b.name));
}
