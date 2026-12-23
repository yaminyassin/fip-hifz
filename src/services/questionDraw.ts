import {
  arrayUnion,
  collection,
  doc,
  getDocsFromServer,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { isSameAssignment, pickRandomPageFromSlot } from "@/evaluation/configHelpers";
import type { CategoryQuestionSlot } from "@/evaluation/types";
import { firestore } from "@/lib/firebase";
import type { AppConfigPreviousQuestions, Participant } from "@/models/models";
import { getEventCollectionPath } from "@/utils/firebaseUtils";

interface DrawRequest {
  eventId: string;
  /** As the organiser saw them when starting the draw. */
  participant: Pick<Participant, "id" | "category" | "assignedQuestions">;
  slots: readonly CategoryQuestionSlot[];
  onReveal: (pages: readonly number[]) => void;
}

/** Someone else changed the participant after the organiser looked. */
export class DrawConflictError extends Error {}

const REVEAL_DELAY_MS = 1000;

/**
 * Saves first and reveals afterwards, so that no screen ever shows a page that
 * the participant does not have. The participant gets all the pages or none, the
 * juries are reopened for them, and the pages are recorded as used so that a
 * later draw does not repeat them.
 */
export async function drawQuestions({
  eventId,
  participant,
  slots,
  onReveal,
}: DrawRequest): Promise<void> {
  if (slots.length === 0) throw new Error(`Category ${participant.category} has no questions`);
  const orderedSlots = [...slots].sort((a, b) => a.questionNumber - b.questionNumber);
  onReveal(orderedSlots.map(() => 0));

  const participantRef = doc(firestore, "events", eventId, "participants", participant.id);
  const historyRef = doc(firestore, "events", eventId, "app_config", "previous_questions");
  // A transaction cannot run a query.
  const juries = await getDocsFromServer(
    collection(firestore, getEventCollectionPath(eventId, "jury"))
  );

  const pages = await runTransaction(firestore, async (transaction) => {
    const [stored, history] = await Promise.all([
      transaction.get(participantRef),
      transaction.get(historyRef),
    ]);
    const current = stored.data() as Participant | undefined;
    if (
      !current?.isActive ||
      current.category !== participant.category ||
      !isSameAssignment(current.assignedQuestions, participant.assignedQuestions)
    ) {
      throw new DrawConflictError(`Participant ${participant.id} changed since the draw started`);
    }

    const used = (history.data() as AppConfigPreviousQuestions | undefined)?.previous_questions;
    const drawn: number[] = [];
    for (const slot of orderedSlots) drawn.push(pickRandomPageFromSlot(slot, used, drawn));

    transaction.update(participantRef, {
      assignedQuestions: drawn,
      activeQuestion: drawn[0],
      updatedAt: serverTimestamp(),
    });
    juries.forEach((jury) => {
      transaction.update(jury.ref, { hasFinishedEvaluating: false, currentQuestion: 1 });
    });
    transaction.set(
      historyRef,
      { previous_questions: arrayUnion(...drawn), updatedAt: serverTimestamp() },
      { merge: true }
    );
    return drawn;
  });

  for (let revealed = 1; revealed <= pages.length; revealed++) {
    await new Promise((resolve) => setTimeout(resolve, REVEAL_DELAY_MS));
    onReveal(pages.map((page, index) => (index < revealed ? page : 0)));
  }
}
