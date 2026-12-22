import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { pickRandomPageFromSlot } from "@/evaluation/configHelpers";
import type { CategoryQuestionSlot } from "@/evaluation/types";
import { firestore } from "@/lib/firebase";
import { getPreviousQuestions } from "@/services/appConfig";
import { getEventCollectionPath } from "@/utils/firebaseUtils";

interface DrawRequest {
  eventId: string;
  participantId: string;
  slots: readonly CategoryQuestionSlot[];
  /** Called with the pages on show after every step; 0 is still rolling. */
  onProgress: (pages: readonly number[]) => void;
}

/**
 * What went wrong during a draw, reported together: only one toast is visible
 * at a time.
 */
export interface DrawProblems {
  noSlots: boolean;
  /** Pages may repeat. */
  previousQuestionsUnreadable: boolean;
  /** 1-based question numbers that were drawn but never saved. */
  unsavedQuestions: number[];
  /** The audience screens were never told about the first page: they are still
   * showing the previous one. */
  activeQuestionNotSet: boolean;
}

/** How long the numbers roll before each page is revealed. */
const REVEAL_DELAY_MS = 1000;

/**
 * Saves the drawn pages. One batch: the participant gets all of them or none,
 * the juries are reopened for them, and they are recorded as used so that a
 * later draw does not repeat them.
 */
async function assignQuestions(
  eventId: string,
  participantId: string,
  pages: readonly number[]
): Promise<void> {
  const juries = await getDocs(collection(firestore, getEventCollectionPath(eventId, "jury")));

  const batch = writeBatch(firestore);
  batch.update(doc(firestore, "events", eventId, "participants", participantId), {
    assignedQuestions: pages,
    activeQuestion: pages[0],
    updatedAt: serverTimestamp(),
  });
  juries.forEach((jury) => {
    batch.update(jury.ref, { hasFinishedEvaluating: false, currentQuestion: 1 });
  });
  batch.set(
    doc(firestore, "events", eventId, "app_config", "previous_questions"),
    { previous_questions: arrayUnion(...pages), updatedAt: serverTimestamp() },
    { merge: true }
  );
  await batch.commit();
}

/** Draws one page per slot, revealing them one by one, and assigns them to the
 * participant. Resolves with what went wrong, or null. */
export async function drawQuestions({
  eventId,
  participantId,
  slots,
  onProgress,
}: DrawRequest): Promise<DrawProblems | null> {
  const problems: DrawProblems = {
    noSlots: slots.length === 0,
    previousQuestionsUnreadable: false,
    unsavedQuestions: [],
    activeQuestionNotSet: false,
  };
  if (problems.noSlots) return problems;

  const orderedSlots = [...slots].sort((a, b) => a.questionNumber - b.questionNumber);
  const pages = orderedSlots.map(() => 0);
  onProgress([...pages]);

  // If this cannot be read the draw goes on, and the operator is told that a
  // page may repeat.
  let previousQuestions: number[] = [];
  try {
    previousQuestions = await getPreviousQuestions(eventId);
  } catch (error) {
    console.error("Error reading the previous questions:", error);
    problems.previousQuestionsUnreadable = true;
  }

  for (const [index, slot] of orderedSlots.entries()) {
    await new Promise((resolve) => setTimeout(resolve, REVEAL_DELAY_MS));
    pages[index] = pickRandomPageFromSlot(slot, [...previousQuestions, ...pages]);
    onProgress([...pages]);

    if (index === 0) {
      // The audience screens follow this value: show them the first page
      // without waiting for the rest of the draw.
      try {
        await updateDoc(doc(firestore, "events", eventId, "participants", participantId), {
          activeQuestion: pages[0],
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        console.error("Error setting the active question:", error);
        problems.activeQuestionNotSet = true;
      }
    }
  }

  try {
    await assignQuestions(eventId, participantId, pages);
    problems.activeQuestionNotSet = false;
  } catch (error) {
    // The cards already showed these pages as if they were assigned, so every
    // one of them is named.
    console.error("Error saving the drawn questions:", error);
    problems.unsavedQuestions = pages.map((_page, index) => index + 1);
  }

  const hasProblems =
    problems.previousQuestionsUnreadable ||
    problems.activeQuestionNotSet ||
    problems.unsavedQuestions.length > 0;
  return hasProblems ? problems : null;
}
