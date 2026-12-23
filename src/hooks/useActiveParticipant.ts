import { useEvent } from "@/contexts/EventContext";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

export const useActiveParticipant = () => {
  const { currentEvent } = useEvent();
  return useLive(currentEvent ? liveSources.activeParticipant(currentEvent) : null);
};
