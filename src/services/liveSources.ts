import {
  collection,
  doc,
  query,
  where,
  type DocumentSnapshot,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import type { LoadEvaluationConfigResult } from "@/evaluation/eventDescriptor";
import { firestore } from "@/lib/firebase";
import { listen } from "@/lib/listen";
import type { LiveSource } from "@/lib/live";
import { PARTICIPANT_PHOTOS_COLLECTION } from "@/lib/photo";
import type { Jury, Participant } from "@/models/models";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { subscribeToEvaluationConfig } from "./evaluationConfig";
import {
  EVALUATION_SCORES_COLLECTION,
  JURY_EVALUATION_INPUTS_COLLECTION,
} from "./evaluationScores";

const inEvent = (eventId: string, name: string) =>
  collection(firestore, getEventCollectionPath(eventId, name));

const withId = <T>(document: DocumentSnapshot) => ({ id: document.id, ...document.data() }) as T;

/** Reads only the documents that changed; the others stay the same objects. */
function listenToAll<T>(
  target: Query,
  toValue: (document: QueryDocumentSnapshot) => T,
  onData: (values: T[]) => void,
  onError: (error: Error) => void
): () => void {
  const values = new Map<string, T>();
  return listen<QuerySnapshot>(
    target,
    (snapshot) => {
      for (const { type, doc: changed } of snapshot.docChanges()) {
        if (type === "removed") values.delete(changed.id);
        else values.set(changed.id, toValue(changed));
      }
      onData(snapshot.docs.map(({ id }) => values.get(id) as T));
    },
    onError
  );
}

function wholeCollection<T>(
  eventId: string,
  name: string,
  toValue: (document: QueryDocumentSnapshot) => T
): LiveSource<T[]> {
  return {
    key: `${eventId}/${name}`,
    eventId,
    start: (onData, onError) => listenToAll(inEvent(eventId, name), toValue, onData, onError),
  };
}

export interface LiveEvaluationConfig {
  result: LoadEvaluationConfigResult | null;
  isServerReachable: boolean;
}

export const liveSources = {
  evaluationConfig: (eventId: string): LiveSource<LiveEvaluationConfig> => ({
    key: `${eventId}/evaluationConfig`,
    eventId,
    start: (onData) => {
      let current: LiveEvaluationConfig = { result: null, isServerReachable: true };
      const change = (changes: Partial<LiveEvaluationConfig>) => {
        current = { ...current, ...changes };
        onData(current);
      };
      return subscribeToEvaluationConfig(eventId, {
        onResult: (result) => change({ result }),
        onConnectionChange: (isServerReachable) => change({ isServerReachable }),
      });
    },
  }),

  participants: (eventId: string) =>
    wholeCollection(eventId, "participants", withId<Participant>),

  juryMembers: (eventId: string) => wholeCollection(eventId, "jury", withId<Jury>),

  evaluationScores: (eventId: string) =>
    wholeCollection<unknown>(eventId, EVALUATION_SCORES_COLLECTION, (document) => document.data()),

  juryEvaluationInputs: (eventId: string) =>
    wholeCollection<unknown>(eventId, JURY_EVALUATION_INPUTS_COLLECTION, (document) =>
      document.data()
    ),

  activeParticipant: (eventId: string): LiveSource<Participant | null> => ({
    key: `${eventId}/activeParticipant`,
    eventId,
    start: (onData, onError) =>
      listenToAll(
        query(inEvent(eventId, "participants"), where("isActive", "==", true)),
        withId<Participant>,
        (active) => onData(active.at(0) ?? null),
        onError
      ),
  }),

  juror: (eventId: string, juryId: string): LiveSource<Jury | null> => ({
    key: `${eventId}/jury/${juryId}`,
    eventId,
    start: (onData, onError) =>
      listen<DocumentSnapshot>(
        doc(inEvent(eventId, "jury"), juryId),
        (snapshot) => onData(snapshot.exists() ? withId<Jury>(snapshot) : null),
        onError
      ),
  }),

  participantPhoto: (eventId: string, participantId: string): LiveSource<string | null> => ({
    key: `${eventId}/${PARTICIPANT_PHOTOS_COLLECTION}/${participantId}`,
    eventId,
    start: (onData) =>
      listen<DocumentSnapshot>(
        doc(inEvent(eventId, PARTICIPANT_PHOTOS_COLLECTION), participantId),
        (snapshot) => {
          const photo: unknown = snapshot.data()?.photo;
          onData(typeof photo === "string" ? photo.trim() || null : null);
        },
        // Without a photo everything still works, so this is not an outage.
        (error) => {
          console.error("Error loading participant photo:", error);
          onData(null);
        }
      ),
  }),
};
