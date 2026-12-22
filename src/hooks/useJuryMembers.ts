import { useEvent } from "@/contexts/EventContext";
import { liveSources } from "@/services/liveSources";
import { useLive } from "./useLive";

export const useJuryMembers = () => {
  const { currentEvent } = useEvent();
  return useLive(currentEvent ? liveSources.juryMembers(currentEvent) : null);
};
