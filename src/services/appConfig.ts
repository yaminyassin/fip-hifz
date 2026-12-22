import { firestore } from "@/lib/firebase";
import { AppConfigPreviousQuestions } from "@/models/models";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";

const PREVIOUS_QUESTIONS_DOC = "previous_questions";

/**
 * Rejects when the list cannot be read: an empty one would mean that every page
 * may be drawn again.
 */
export const getPreviousQuestions = async (eventId: string): Promise<number[]> => {
  const snapshot = await getDoc(
    doc(firestore, "events", eventId, "app_config", PREVIOUS_QUESTIONS_DOC)
  );
  const data = snapshot.data() as AppConfigPreviousQuestions | undefined;
  return data?.previous_questions ?? [];
};

export const setPreviousQuestions = async (
  eventId: string,
  questionPages: number[]
): Promise<void> => {
  try {
    const docRef = doc(
      firestore,
      "events",
      eventId,
      "app_config",
      PREVIOUS_QUESTIONS_DOC
    );
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      await updateDoc(docRef, {
        previous_questions: questionPages,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        previous_questions: questionPages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.error("Error setting previous_questions:", error);
    throw new Error("Failed to set previous questions.");
  }
};

export const clearPreviousQuestions = async (eventId: string): Promise<void> => {
  try {
    const docRef = doc(
      firestore,
      "events",
      eventId,
      "app_config",
      PREVIOUS_QUESTIONS_DOC
    );

    await updateDoc(docRef, {
      previous_questions: [],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error("Error clearing previous questions:", error);
    throw new Error("Failed to clear previous questions.");
  }
};
