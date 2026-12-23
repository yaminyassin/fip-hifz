import { firestore } from "@/lib/firebase";
import { Participant } from "@/models/models";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import {
  assertValidParticipantId,
  generateParticipantId,
} from "@/lib/participantId";
import { PARTICIPANT_PHOTOS_COLLECTION } from "@/lib/photo";
import {
  EVALUATION_SCORES_COLLECTION,
  JURY_EVALUATION_INPUTS_COLLECTION,
} from "@/services/evaluationScores";
import {
  collection,
  deleteField,
  doc,
  serverTimestamp,
  query,
  getDocsFromServer,
  runTransaction,
  where,
  writeBatch,
  type DocumentData,
  type UpdateData,
} from "firebase/firestore";

type ParticipantInput = Omit<
  Participant,
  "id" | "assignedQuestions" | "evaluationStarted"
> & {
  assignedQuestions?: number[];
};

/** What the participant form edits. Everything else on the document is the state
 * of a running competition and must not be written back from a form that was
 * opened a while ago. */
export type ParticipantDetails = Pick<
  Participant,
  | "name"
  | "age"
  | "country"
  | "category"
  | "school"
  | "scheduled"
  | "flag"
  | "parentsName"
  | "phoneNum"
  | "email"
  | "photo"
>;

const MAX_PARTICIPANT_ID_SUFFIX = 100;
const FIRESTORE_BATCH_LIMIT = 500;

function participantDocumentRef(eventId: string, participantId: string) {
  return doc(
    collection(firestore, getEventCollectionPath(eventId, "participants")),
    participantId
  );
}

function participantPhotoDocumentRef(eventId: string, participantId: string) {
  return doc(
    collection(firestore, getEventCollectionPath(eventId, PARTICIPANT_PHOTOS_COLLECTION)),
    participantId
  );
}

function participantEvaluationQuery(
  eventId: string,
  collectionName: string,
  participantId: string
) {
  const collectionRef = collection(
    firestore,
    getEventCollectionPath(eventId, collectionName)
  );
  return query(collectionRef, where("participantId", "==", participantId));
}

export const createParticipant = async (
  eventId: string,
  participant: ParticipantInput
): Promise<string> => {
  const baseId = generateParticipantId(participant.name);
  assertValidParticipantId(baseId);

  const { photo, hasPhoto: _ignoredHasPhoto, ...participantFields } = participant;
  void _ignoredHasPhoto;
  const normalizedPhoto = photo?.trim() ?? "";

  const newParticipant = {
    ...participantFields,
    hasPhoto: normalizedPhoto.length > 0,
    assignedQuestions: participant.assignedQuestions || [],
    isDone: participant.isDone || false,
    isActive: participant.isActive || false,
    evaluationStarted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Two people can have the same name, so this takes the first free id: name,
  // name_1, name_2. The transaction checks again, in case someone else takes it
  // meanwhile.
  return runTransaction(firestore, async (transaction) => {
    for (let suffix = 0; suffix <= MAX_PARTICIPANT_ID_SUFFIX; suffix++) {
      const candidateId = suffix === 0 ? baseId : `${baseId}_${suffix}`;
      const candidateRef = participantDocumentRef(eventId, candidateId);
      const existing = await transaction.get(candidateRef);
      if (!existing.exists()) {
        transaction.set(candidateRef, newParticipant);
        if (normalizedPhoto.length > 0) {
          transaction.set(participantPhotoDocumentRef(eventId, candidateId), {
            photo: normalizedPhoto,
            updatedAt: serverTimestamp(),
          });
        }
        return candidateId;
      }
    }
    throw new Error(
      `Unable to allocate a unique participant id for base ${JSON.stringify(baseId)}`
    );
  });
};

export const updateParticipant = async (
  eventId: string,
  id: string,
  participant: ParticipantDetails
): Promise<void> => {
  const participantRef = participantDocumentRef(eventId, id);
  const photoRef = participantPhotoDocumentRef(eventId, id);
  const { photo, ...participantFields } = participant;

  await runTransaction(firestore, async (transaction) => {
    const currentSnapshot = await transaction.get(participantRef);
    if (!currentSnapshot.exists()) throw new Error(`Participant ${JSON.stringify(id)} does not exist`);
    const current = currentSnapshot.data() as Participant;
    if (current.category !== participant.category) {
      const hasAssignments = current.assignedQuestions.length > 0;
      const hasProgress = current.activeQuestion !== 0 || current.isDone;
      if (hasAssignments || hasProgress || current.evaluationStarted === true) {
        throw new Error(
          "Category cannot be changed after questions have been assigned or evaluation has started"
        );
      }
    }

    const updatePayload: UpdateData<DocumentData> = {
      ...participantFields,
      updatedAt: serverTimestamp(),
    };

    if (photo !== undefined) {
      const normalizedPhoto = photo.trim();
      if (normalizedPhoto.length > 0) {
        transaction.set(photoRef, {
          photo: normalizedPhoto,
          updatedAt: serverTimestamp(),
        });
        updatePayload.hasPhoto = true;
      } else {
        transaction.delete(photoRef);
        updatePayload.hasPhoto = false;
      }
      if ("photo" in current) {
        updatePayload.photo = deleteField();
      }
    }

    transaction.update(participantRef, updatePayload);
  });
};

/**
 * Deletes the marks as well, because a later participant can get the same id. A
 * mark saved at the same moment can be left behind.
 */
export const deleteParticipant = async (
  eventId: string,
  id: string
): Promise<void> => {
  const participantRef = participantDocumentRef(eventId, id);
  const photoRef = participantPhotoDocumentRef(eventId, id);
  const [evaluationScores, juryEvaluationInputs] = await Promise.all([
    getDocsFromServer(participantEvaluationQuery(eventId, EVALUATION_SCORES_COLLECTION, id)),
    getDocsFromServer(participantEvaluationQuery(eventId, JURY_EVALUATION_INPUTS_COLLECTION, id)),
  ]);

  // The participant last: if a batch fails, running it again still finds the
  // rest.
  const refs = [
    ...evaluationScores.docs.map((snapshot) => snapshot.ref),
    ...juryEvaluationInputs.docs.map((snapshot) => snapshot.ref),
    photoRef,
    participantRef,
  ];

  for (let start = 0; start < refs.length; start += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(firestore);
    for (const ref of refs.slice(start, start + FIRESTORE_BATCH_LIMIT)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
};

/** Another organiser activated someone whom this one had not seen as active. */
export class ActivationConflictError extends Error {}

/**
 * Makes one participant the active one, and nobody else.
 *
 * A transaction in the browser cannot contain a query, so it would not notice
 * someone else becoming active meanwhile. Every activation therefore also reads
 * and writes one shared document: of two at the same time, the second has to
 * start again, and then finds the first.
 *
 * Every jury is reopened as well: when the pages were drawn before, nothing
 * else would do that.
 *
 * The queries have to be answered by the server. Offline they would be answered
 * from memory. The same goes for the batches here, which Firestore would send
 * after reconnecting, over whatever another organiser chose in the meantime.
 *
 * @param seenActive who was active on the organiser's screen
 */
export const activateParticipant = async (
  eventId: string,
  participantId: string,
  seenActive: readonly string[]
): Promise<void> => {
  const participantsRef = collection(
    firestore,
    getEventCollectionPath(eventId, "participants")
  );
  const activationRef = doc(
    collection(firestore, getEventCollectionPath(eventId, "app_config")),
    "activation"
  );
  const juries = await getDocsFromServer(
    collection(firestore, getEventCollectionPath(eventId, "jury"))
  );

  await runTransaction(firestore, async (transaction) => {
    // Before the query: what changes after this read makes the commit fail.
    await transaction.get(activationRef);
    const active = await getDocsFromServer(query(participantsRef, where("isActive", "==", true)));
    const others = active.docs.filter(({ id }) => id !== participantId);
    // Already done, by someone else or by an attempt whose answer got lost.
    if (active.size === 1 && others.length === 0) return;
    if (others.some(({ id }) => !seenActive.includes(id))) {
      throw new ActivationConflictError("Another organiser activated a different participant");
    }

    others.forEach((snapshot) => transaction.update(snapshot.ref, { isActive: false }));
    transaction.update(doc(participantsRef, participantId), { isActive: true, isDone: false });
    juries.forEach((snapshot) => {
      transaction.update(snapshot.ref, { hasFinishedEvaluating: false, currentQuestion: 1 });
    });
    transaction.set(activationRef, { participantId, updatedAt: serverTimestamp() });
  });
};

export const resetAllParticipantStatuses = async (eventId: string): Promise<void> => {
  const participants = await getDocsFromServer(
    collection(firestore, getEventCollectionPath(eventId, "participants"))
  );
  const batch = writeBatch(firestore);
  participants.forEach((participant) => {
    batch.update(participant.ref, { isDone: false });
  });
  await batch.commit();
};

/** Someone else changed who is active, or their pages. */
export class ParticipantChangedError extends Error {}

/**
 * Not a plain update: without a connection Firestore would keep that and send
 * it after reconnecting, when the participant may have other pages.
 */
export const updateActiveQuestion = async (
  eventId: string,
  participantId: string,
  pageNumber: number
): Promise<void> => {
  const participantRef = participantDocumentRef(eventId, participantId);
  await runTransaction(firestore, async (transaction) => {
    const participant = (await transaction.get(participantRef)).data() as Participant | undefined;
    if (!participant?.isActive || !participant.assignedQuestions.includes(pageNumber)) {
      throw new ParticipantChangedError(`Page ${pageNumber} no longer belongs to ${participantId}`);
    }
    transaction.update(participantRef, {
      activeQuestion: pageNumber,
      updatedAt: serverTimestamp(),
    });
  });
};

export const markParticipantDone = async (
  eventId: string,
  participantId: string
): Promise<void> => {
  const participantRef = participantDocumentRef(eventId, participantId);
  await runTransaction(firestore, async (transaction) => {
    const participant = await transaction.get(participantRef);
    if (participant.data()?.isActive !== true) {
      throw new ParticipantChangedError(
        `Participant ${JSON.stringify(participantId)} is no longer active`
      );
    }
    transaction.update(participantRef, { isActive: false, isDone: true });
  });
};
