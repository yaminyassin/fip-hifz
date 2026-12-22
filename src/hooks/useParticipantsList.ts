import { useEvent } from "@/contexts/EventContext";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

export const useParticipantsList = () => {
  const { currentEvent } = useEvent();
  return useLive(currentEvent ? liveSources.participants(currentEvent) : null);
};
