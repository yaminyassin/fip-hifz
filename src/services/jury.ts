import { firestore } from "@/lib/firebase";
import {
  doc,
  updateDoc,
  getDoc,
  setDoc,
  collection,
  deleteDoc,
  getDocs,
  writeBatch,
} from "firebase/firestore";
import { Jury } from "@/models/models";
import { getEventCollectionPath } from "@/utils/firebaseUtils";

export const updateJuryProgress = async (
  eventId: string,
  juryId: string,
  currentQuestion: number,
  hasFinishedEvaluating: boolean
) => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const juryRef = doc(juryCollection, juryId);

  await updateDoc(juryRef, {
    currentQuestion,
    hasFinishedEvaluating,
  });
};

export const getJuryMember = async (eventId: string, juryId: string): Promise<Jury | null> => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const juryRef = doc(juryCollection, juryId);
  const juryDoc = await getDoc(juryRef);

  if (!juryDoc.exists()) {
    return null;
  }

  return { id: juryDoc.id, ...juryDoc.data() } as Jury;
};

export const addJury = async (eventId: string, jury: Omit<Jury, "id">): Promise<string> => {
  const juryRef = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const docRef = doc(juryRef);
  await setDoc(docRef, { ...jury, id: docRef.id });

  return docRef.id;
};

export const updateJury = async (
  eventId: string,
  id: string,
  jury: Partial<Omit<Jury, "id">>
): Promise<void> => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const juryRef = doc(juryCollection, id);
  await updateDoc(juryRef, jury);
};

export const deleteJury = async (eventId: string, id: string): Promise<void> => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const juryRef = doc(juryCollection, id);
  await deleteDoc(juryRef);
};

export const updateJuryActiveStatus = async (
  eventId: string,
  juryId: string,
  isActive: boolean
): Promise<void> => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const juryRef = doc(juryCollection, juryId);
  await updateDoc(juryRef, { isActive });
};

export const updateJuryEvaluationStatus = async (
  eventId: string,
  juryId: string,
  hasFinishedEvaluating: boolean
): Promise<void> => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const juryRef = doc(juryCollection, juryId);
  await updateDoc(juryRef, { hasFinishedEvaluating });
};

export const setAllJuryActive = async (eventId: string, isActive: boolean): Promise<void> => {
  const juryCollection = collection(firestore, getEventCollectionPath(eventId, "jury"));
  const jurySnapshot = await getDocs(juryCollection);

  const batch = writeBatch(firestore);

  jurySnapshot.docs.forEach((doc) => {
    batch.update(doc.ref, { isActive });
  });

  await batch.commit();
};
