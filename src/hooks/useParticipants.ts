import { useEffect, useEffectEvent } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { collection, type QuerySnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { useEvent } from "@/contexts/EventContext";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import {
  EVALUATION_SCORES_COLLECTION,
  JURY_EVALUATION_INPUTS_COLLECTION,
} from "@/services/evaluationScores";
import {
  IncrementalScoringStore,
  computeParticipantScoring,
  type ParticipantWithScores,
  type RawEvaluationScoreDoc,
  type RawJuryEvaluationInputsDoc,
} from "./incrementalScoring";
import { liveQueries } from "./liveQueries";
import { useFirestoreListener } from "./useFirestoreListener";
import { useLiveQuery, useReportListenerError } from "./useLiveQuery";
import { participantsListenerKey } from "./useParticipantsList";

export {
  computeParticipantScoring,
  type ParticipantWithScores,
  type RawEvaluationScoreDoc,
  type RawJuryEvaluationInputsDoc,
};

// Kept while the app runs, so that coming back to a page does not decode and
// score everything again.
const scoringStores = new WeakMap<QueryClient, Map<string, IncrementalScoringStore>>();

function storeFor(queryClient: QueryClient, eventId: string): IncrementalScoringStore {
  let byEvent = scoringStores.get(queryClient);
  if (!byEvent) {
    byEvent = new Map();
    scoringStores.set(queryClient, byEvent);
  }
  let store = byEvent.get(eventId);
  if (!store) {
    store = new IncrementalScoringStore(eventId);
    byEvent.set(eventId, store);
  }
  return store;
}

function isStoreActive(
  queryClient: QueryClient,
  eventId: string,
  store: IncrementalScoringStore
): boolean {
  return scoringStores.get(queryClient)?.get(eventId) === store;
}

function resetStoreCollection(
  queryClient: QueryClient,
  eventId: string | null,
  collectionKind: "participants" | "scores" | "adjustments"
) {
  if (!eventId) return;
  const store = scoringStores.get(queryClient)?.get(eventId);
  if (!store) return;
  if (collectionKind === "participants") store.resetParticipants();
  else if (collectionKind === "scores") store.resetScores();
  else store.resetAdjustments();
}

export function clearScoringStores(queryClient: QueryClient, eventId?: string) {
  const byEvent = scoringStores.get(queryClient);
  if (!byEvent) return;
  if (eventId === undefined) {
    byEvent.forEach((store) => store.dispose());
    byEvent.clear();
  } else {
    byEvent.get(eventId)?.dispose();
    byEvent.delete(eventId);
  }
}

export const useParticipants = () => {
  const queryClient = useQueryClient();
  const reportListenerError = useReportListenerError();
  const { currentEvent, evaluationConfig } = useEvent();

  const publish = async (
    eventId: string,
    store: IncrementalScoringStore,
    config: EventEvaluationConfigV2 | null
  ) => {
    // Without the config there is nothing to score by yet.
    if (!config) return;
    store.setConfig(config);
    const scored = await store.compute();
    // The component may be gone by now. The result is still good, unless the
    // event was left.
    if (scored !== null && isStoreActive(queryClient, eventId, store)) {
      queryClient.setQueryData(liveQueries.participants(eventId).queryKey, scored);
    }
  };

  const shouldPublish = (eventId: string, store: IncrementalScoringStore, changed: boolean) =>
    changed ||
    !store.getLatestOutput() ||
    queryClient.getQueryData(liveQueries.participants(eventId).queryKey) === undefined;

  const clearErrors = useEffectEvent((eventId: string) => {
    reportListenerError(eventId, "participants", null);
    reportListenerError(eventId, "scores", null);
    reportListenerError(eventId, "adjustments", null);
  });

  useEffect(() => {
    if (currentEvent) clearErrors(currentEvent);
  }, [currentEvent]);

  useFirestoreListener<QuerySnapshot>({
    key: currentEvent && participantsListenerKey(currentEvent),
    eventId: currentEvent,
    target: () =>
      collection(firestore, getEventCollectionPath(currentEvent!, "participants")),
    onData: (snapshot, isFirst) => {
      if (!currentEvent) return;
      reportListenerError(currentEvent, "participants", null);
      const store = storeFor(queryClient, currentEvent);
      const changed = store.applyParticipantsSnapshot(snapshot, isFirst);
      if (shouldPublish(currentEvent, store, changed)) {
        void publish(currentEvent, store, evaluationConfig);
      }
    },
    onError: (error) => {
      console.error("Error in participants listener:", error);
      if (currentEvent) reportListenerError(currentEvent, "participants", error.message);
    },
    onCloseId: "incremental-scoring:participants",
    onClose: (closedEventId) =>
      resetStoreCollection(queryClient, closedEventId, "participants"),
  });

  useFirestoreListener<QuerySnapshot>({
    key: currentEvent && `evaluation-scores-${currentEvent}`,
    eventId: currentEvent,
    target: () =>
      collection(
        firestore,
        getEventCollectionPath(currentEvent!, EVALUATION_SCORES_COLLECTION)
      ),
    onData: (snapshot, isFirst) => {
      if (!currentEvent) return;
      reportListenerError(currentEvent, "scores", null);
      const store = storeFor(queryClient, currentEvent);
      const changed = store.applyScoresSnapshot(snapshot, isFirst);
      if (shouldPublish(currentEvent, store, changed)) {
        void publish(currentEvent, store, evaluationConfig);
      }
    },
    onError: (error) => {
      console.error(`Error in ${EVALUATION_SCORES_COLLECTION} listener:`, error);
      if (currentEvent) reportListenerError(currentEvent, "scores", error.message);
    },
    onCloseId: "incremental-scoring:scores",
    onClose: (closedEventId) => resetStoreCollection(queryClient, closedEventId, "scores"),
  });

  useFirestoreListener<QuerySnapshot>({
    key: currentEvent && `jury-evaluation-inputs-${currentEvent}`,
    eventId: currentEvent,
    target: () =>
      collection(
        firestore,
        getEventCollectionPath(currentEvent!, JURY_EVALUATION_INPUTS_COLLECTION)
      ),
    onData: (snapshot, isFirst) => {
      if (!currentEvent) return;
      reportListenerError(currentEvent, "adjustments", null);
      const store = storeFor(queryClient, currentEvent);
      const changed = store.applyAdjustmentsSnapshot(snapshot, isFirst);
      if (shouldPublish(currentEvent, store, changed)) {
        void publish(currentEvent, store, evaluationConfig);
      }
    },
    onError: (error) => {
      console.error(`Error in ${JURY_EVALUATION_INPUTS_COLLECTION} listener:`, error);
      if (currentEvent) reportListenerError(currentEvent, "adjustments", error.message);
    },
    onCloseId: "incremental-scoring:adjustments",
    onClose: (closedEventId) =>
      resetStoreCollection(queryClient, closedEventId, "adjustments"),
  });

  const publishOnConfigChange = useEffectEvent(
    (eventId: string, config: EventEvaluationConfigV2 | null) => {
      const store = storeFor(queryClient, eventId);
      const changed = store.setConfig(config);
      if (config && store.isReady() && (changed || !store.getLatestOutput())) {
        void publish(eventId, store, config);
      }
    }
  );

  // Config just became ready (after prewarm) or published rules changed: same
  // documents, fresh scores.
  useEffect(() => {
    if (currentEvent) publishOnConfigChange(currentEvent, evaluationConfig);
  }, [currentEvent, evaluationConfig]);

  return useLiveQuery(liveQueries.participants(currentEvent));
};
