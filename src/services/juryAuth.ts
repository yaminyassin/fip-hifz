import { firestore } from "@/lib/firebase";
import { doc, getDoc, collection } from "firebase/firestore";
import { Jury } from "@/models/models";
import { updateJuryActiveStatus } from "./jury";
import { getEventCollectionPath } from "@/utils/firebaseUtils";

export const authenticateJury = async (eventId: string, juryId: string): Promise<Jury | null> => {
  const juryRef = doc(collection(firestore, getEventCollectionPath(eventId, "jury")), juryId);
  const juryDoc = await getDoc(juryRef);
  if (!juryDoc.exists()) return null;

  const data = juryDoc.data() as Jury;
  // Always active again: on a reload, the page that goes away has just set this
  // to inactive. It also opens the connection that a later deactivation needs.
  await updateJuryActiveStatus(eventId, juryId, true);
  return { ...data, id: juryDoc.id, isActive: true };
};

const authenticatedJuryStorageKey = (eventId: string): string =>
  `authenticatedJuryId:${eventId}`;

export const setAuthenticatedJury = (eventId: string, juryId: string): void => {
  sessionStorage.setItem(authenticatedJuryStorageKey(eventId), juryId);
};

export const getAuthenticatedJury = (eventId: string): string | null => {
  return sessionStorage.getItem(authenticatedJuryStorageKey(eventId));
};

export const clearAuthenticatedJury = (eventId: string): void => {
  sessionStorage.removeItem(authenticatedJuryStorageKey(eventId));
};

export const deactivateJurySession = async (
  eventId: string,
  juryId: string
): Promise<void> => {
  await updateJuryActiveStatus(eventId, juryId, false);
};

export const logoutJury = async (eventId: string): Promise<void> => {
  try {
    const juryId = getAuthenticatedJury(eventId);

    if (juryId) {
      await updateJuryActiveStatus(eventId, juryId, false);
    }

    clearAuthenticatedJury(eventId);
  } catch (error) {
    console.error("Error during jury logout:", error);
    clearAuthenticatedJury(eventId);
    throw error;
  }
};
