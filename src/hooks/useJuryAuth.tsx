import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useEvent } from "@/contexts/EventContext";
import { readJurySession, storeJurySession } from "@/lib/eventIdentity";
import { closeLive } from "@/lib/live";
import { updateJuryActiveStatus } from "@/services/jury";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

/**
 * Nothing on screen waits for this: Firestore shows its own writes at once, and
 * sends them when there is a connection.
 */
function reportPresence(eventId: string, juryId: string, isPresent: boolean) {
  updateJuryActiveStatus(eventId, juryId, isPresent).catch((error: unknown) => {
    console.error("Error reporting whether the juror is present:", error);
  });
}

/** Belongs in a component that is mounted anew for another event. */
export const useJuryAuth = () => {
  const navigate = useNavigate();
  const { currentEvent } = useEvent();
  const [juryId, setJuryId] = useState(() => currentEvent && readJurySession(currentEvent));
  const { data: juryMember } = useLive(
    currentEvent && juryId ? liveSources.juror(currentEvent, juryId) : null
  );

  const wasRemoved = juryMember === null;
  useEffect(() => {
    if (currentEvent && wasRemoved) storeJurySession(currentEvent, null);
  }, [currentEvent, wasRemoved]);

  useEffect(() => {
    if (!currentEvent || !juryId) return;

    // Also when the juror is shown as present: on a reload, the page that goes
    // away has just reported the opposite. And it opens the connection that the
    // report below needs, for which there is no time once the page closes.
    reportPresence(currentEvent, juryId, true);

    const handlePageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) reportPresence(currentEvent, juryId, false);
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, [currentEvent, juryId]);

  const handleLogin = (id: string) => {
    if (!currentEvent) return;
    storeJurySession(currentEvent, id);
    setJuryId(id);
  };

  const handleLogout = async () => {
    if (!currentEvent || !juryId) return;
    reportPresence(currentEvent, juryId, false);
    storeJurySession(currentEvent, null);
    setJuryId(null);
    await navigate({ to: "/" });
    closeLive();
  };

  return {
    juryId,
    juryMember,
    isAuthenticated: Boolean(juryId && juryMember),
    isChecking: Boolean(juryId) && juryMember === undefined,
    handleLogin,
    handleLogout,
  };
};
