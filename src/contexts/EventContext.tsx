import {
  createContext,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { LoadEvaluationConfigResult } from "@/evaluation/eventDescriptor";
import type {
  EventEvaluationConfigV2,
  EventEvaluationDescriptorV2,
} from "@/evaluation/types";
import { rememberLastEvent } from "@/lib/eventIdentity";
import { subscribeToEvaluationConfig } from "@/services/evaluationConfig";

/** Only `ready` comes with a config. Nothing falls back to a default one:
 * scored pages wait behind `<EvaluationConfigGate>`. */
export type EvaluationConfigStatus = "idle" | "loading" | "ready" | "failClosed";

interface EventContextType {
  currentEvent: string | null;
  evaluationConfigStatus: EvaluationConfigStatus;
  evaluationConfig: EventEvaluationConfigV2 | null;
  evaluationDescriptor: EventEvaluationDescriptorV2 | null;
  evaluationConfigError: string | null;
  /** False while the server cannot be reached: what is on screen may be out of
   * date, and nothing is being saved. */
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

interface LoadedConfig {
  eventId: string;
  result: LoadEvaluationConfigResult;
}

interface EventProviderProps {
  /** From the URL, see src/routes/__root.tsx. */
  currentEvent: string | null;
  children: ReactNode;
}

export const EventProvider = ({ currentEvent, children }: EventProviderProps) => {
  const [loadedConfig, setLoadedConfig] = useState<LoadedConfig | null>(null);
  // Firestore notices a lost connection eventually, the browser at once.
  const [isServerReachable, setIsServerReachable] = useState(true);
  const isOnline = useSyncExternalStore(subscribeToOnline, () => navigator.onLine);

  // Derived from the event the config was loaded FOR, so there is no frame in
  // which the previous event's config is paired with a new event.
  const result = loadedConfig?.eventId === currentEvent ? loadedConfig.result : null;
  const ready = result?.status === "ready" ? result : null;
  const evaluationConfigStatus: EvaluationConfigStatus = !currentEvent
    ? "idle"
    : (result?.status ?? "loading");

  useEffect(() => {
    if (!currentEvent) return;
    rememberLastEvent(currentEvent);
    return subscribeToEvaluationConfig(currentEvent, {
      onResult: (loaded) => setLoadedConfig({ eventId: currentEvent, result: loaded }),
      onConnectionChange: setIsServerReachable,
    });
  }, [currentEvent]);

  return (
    <EventContext
      value={{
        currentEvent,
        evaluationConfigStatus,
        evaluationConfig: ready?.config ?? null,
        evaluationDescriptor: ready?.descriptor ?? null,
        evaluationConfigError: result?.status === "failClosed" ? result.reason : null,
        isConnected: isOnline && (currentEvent === null || isServerReachable),
      }}
    >
      {children}
    </EventContext>
  );
};
