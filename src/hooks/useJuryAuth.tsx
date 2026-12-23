import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useEvent } from "@/contexts/EventContext";
import { readJurySession, storeJurySession } from "@/lib/eventIdentity";
import { closeLive } from "@/lib/live";
import { updateJuryActiveStatus } from "@/services/jury";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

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

  // Nothing on screen waits for this. On a reload it is repeated, because the
  // page may have gone away before the first one was sent. Only an organiser
  // takes it back: this page cannot tell whether the juror still has another
  // device open.
  useEffect(() => {
    if (!currentEvent || !juryId) return;
    updateJuryActiveStatus(currentEvent, juryId, true).catch((error: unknown) => {
      console.error("Error activating the juror:", error);
    });
  }, [currentEvent, juryId]);

  const handleLogin = (id: string) => {
    if (!currentEvent) return;
    storeJurySession(currentEvent, id);
    setJuryId(id);
  };

  const handleLogout = async () => {
    if (!currentEvent || !juryId) return;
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
