import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { doc, type DocumentSnapshot } from "firebase/firestore";

import { useEvent } from "@/contexts/EventContext";
import { firestore } from "@/lib/firebase";
import type { Jury } from "@/models/models";
import {
  authenticateJury,
  clearAuthenticatedJury,
  deactivateJurySession,
  getAuthenticatedJury,
  logoutJury,
} from "@/services/juryAuth";
import { getEventCollectionPath } from "@/utils/firebaseUtils";
import { liveQueries } from "./liveQueries";
import { cleanupAllListeners, useFirestoreListener } from "./useFirestoreListener";
import { useLiveQuery } from "./useLiveQuery";
import { clearScoringStores } from "./useParticipants";

type JuryAuthState =
  | { kind: "anonymous"; eventId: string | null }
  | { kind: "checking"; eventId: string; juryId: string }
  | { kind: "authenticated"; eventId: string; juryId: string };

type StoredJury = Omit<Jury, "id"> & { id?: string };

function isStoredJury(value: unknown): value is StoredJury {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "currentQuestion" in value &&
    typeof value.currentQuestion === "number" &&
    Number.isInteger(value.currentQuestion) &&
    "hasFinishedEvaluating" in value &&
    typeof value.hasFinishedEvaluating === "boolean" &&
    "isActive" in value &&
    typeof value.isActive === "boolean" &&
    (!("id" in value) || typeof value.id === "string")
  );
}

const RESTORE_RETRY_MS = 3000;

function storedJuryState(eventId: string | null): JuryAuthState {
  if (!eventId) return { kind: "anonymous", eventId: null };

  const juryId = getAuthenticatedJury(eventId);
  return juryId
    ? { kind: "checking", eventId, juryId }
    : { kind: "anonymous", eventId };
}

export const useJuryAuth = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentEvent } = useEvent();
  const [authState, setAuthState] = useState(() => storedJuryState(currentEvent));
  if (authState.eventId !== currentEvent) {
    // Another event has its own jury session.
    setAuthState(storedJuryState(currentEvent));
  }

  const juryId = authState.kind === "anonymous" ? null : authState.juryId;
  const isAuthenticated = authState.kind === "authenticated";
  const isChecking = authState.kind === "checking";

  useEffect(() => {
    if (!currentEvent || authState.kind !== "checking") return;

    const restoringJuryId = authState.juryId;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const restore = () => {
      authenticateJury(currentEvent, restoringJuryId).then(
        (jury) => {
          if (cancelled) return;

          if (!jury) {
            clearAuthenticatedJury(currentEvent);
            setAuthState({ kind: "anonymous", eventId: currentEvent });
            return;
          }

          queryClient.setQueryData(liveQueries.jury(currentEvent, restoringJuryId).queryKey, jury);
          setAuthState({
            kind: "authenticated",
            eventId: currentEvent,
            juryId: restoringJuryId,
          });
        },
        (error: unknown) => {
          // Most likely no connection. Whoever was logged in still is.
          console.error("Error restoring the jury session:", error);
          if (!cancelled) retryTimer = setTimeout(restore, RESTORE_RETRY_MS);
        }
      );
    };
    restore();

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
    };
  }, [authState, currentEvent, queryClient]);

  useEffect(() => {
    if (!currentEvent || !juryId || !isAuthenticated) return;

    const handlePageHide = (event: PageTransitionEvent) => {
      if (event.persisted) return;

      void deactivateJurySession(currentEvent, juryId).catch((error) => {
        console.error("Error deactivating jury session:", error);
      });
    };

    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, [currentEvent, isAuthenticated, juryId]);

  const endSession = (eventId: string, endedJuryId: string) => {
    clearAuthenticatedJury(eventId);
    queryClient.setQueryData(liveQueries.jury(eventId, endedJuryId).queryKey, null);
    setAuthState({ kind: "anonymous", eventId });
  };

  useFirestoreListener<DocumentSnapshot>({
    key: currentEvent && isAuthenticated ? `jury-member-${currentEvent}-${juryId}` : null,
    eventId: currentEvent,
    target: () => doc(firestore, getEventCollectionPath(currentEvent!, "jury"), juryId!),
    onData: (snapshot) => {
      if (!currentEvent || !juryId) return;

      const storedJury = snapshot.data();
      if (!isStoredJury(storedJury)) {
        if (snapshot.exists()) console.error("Stored jury document has an invalid shape");
        endSession(currentEvent, juryId);
        return;
      }

      queryClient.setQueryData(liveQueries.jury(currentEvent, juryId).queryKey, {
        ...storedJury,
        id: snapshot.id,
      });
    },
    onError: (error) => {
      console.error("Error validating jury session:", error);
      if (currentEvent && juryId) endSession(currentEvent, juryId);
    },
  });

  const { data: juryMember } = useLiveQuery(liveQueries.jury(currentEvent, juryId));

  const handleLoginSuccess = (jury: Jury) => {
    if (!currentEvent) return;
    queryClient.setQueryData(liveQueries.jury(currentEvent, jury.id).queryKey, jury);
    setAuthState({
      kind: "authenticated",
      eventId: currentEvent,
      juryId: jury.id,
    });
  };

  const handleLogout = async () => {
    if (!currentEvent) return;

    // The session ends here even if the server could not be told.
    await logoutJury(currentEvent).catch((error: unknown) => {
      console.error("Error during logout:", error);
    });
    setAuthState({ kind: "anonymous", eventId: currentEvent });
    await navigate({ to: "/" });
    // Nothing of the event stays behind for the next person on this device.
    cleanupAllListeners(queryClient);
    clearScoringStores(queryClient);
    queryClient.clear();
  };

  return {
    isAuthenticated,
    isChecking,
    juryId,
    juryMember,
    handleLoginSuccess,
    handleLogout,
  };
};
