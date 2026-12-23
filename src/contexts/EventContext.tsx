import { createContext, use, useEffect, useSyncExternalStore, type ReactNode } from "react";
import type {
  EventEvaluationConfigV2,
  EventEvaluationDescriptorV2,
} from "@/evaluation/types";
import { useLive } from "@/hooks/useLive";
import { rememberLastEvent } from "@/lib/eventIdentity";
import { liveSources } from "@/services/liveSources";

export type EvaluationConfigStatus = "idle" | "loading" | "ready" | "failClosed";

interface EventContextType {
  currentEvent: string | null;
  evaluationConfigStatus: EvaluationConfigStatus;
  evaluationConfig: EventEvaluationConfigV2 | null;
  evaluationDescriptor: EventEvaluationDescriptorV2 | null;
  evaluationConfigError: string | null;
  isConnected: boolean;
}

const EventContext = createContext<EventContextType | undefined>(undefined);

export const useEvent = () => {
  const context = use(EventContext);
  if (!context) {
    throw new Error("useEvent must be used within an EventProvider");
  }
  return context;
};

function subscribeToOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

interface EventProviderProps {
  currentEvent: string | null;
  children: ReactNode;
}

export const EventProvider = ({ currentEvent, children }: EventProviderProps) => {
  const isOnline = useSyncExternalStore(subscribeToOnline, () => navigator.onLine);
  const { data: live } = useLive(currentEvent ? liveSources.evaluationConfig(currentEvent) : null);
  const result = live?.result ?? null;
  const ready = result?.status === "ready" ? result : null;
  const evaluationConfigStatus: EvaluationConfigStatus = !currentEvent
    ? "idle"
    : (result?.status ?? "loading");

  useEffect(() => {
    if (currentEvent) rememberLastEvent(currentEvent);
  }, [currentEvent]);

  return (
    <EventContext
      value={{
        currentEvent,
        evaluationConfigStatus,
        evaluationConfig: ready?.config ?? null,
        evaluationDescriptor: ready?.descriptor ?? null,
        evaluationConfigError: result?.status === "failClosed" ? result.reason : null,
        isConnected: isOnline && live?.isServerReachable !== false,
      }}
    >
      {children}
    </EventContext>
  );
};
