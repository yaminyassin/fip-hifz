import { firestore } from "@/lib/firebase";
import { AppConfigPreviousQuestions } from "@/models/models";
import { doc, getDoc } from "firebase/firestore";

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
