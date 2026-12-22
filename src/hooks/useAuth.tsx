import { createContext, use, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { readAuthenticatedEvents, storeAuthenticatedEvents } from "@/lib/eventIdentity";
import { verifyEventPassword } from "@/services/eventAuth";
import { cleanupEventListeners } from "./useFirestoreListener";
import { clearScoringStores } from "./useParticipants";

interface AuthContextType {
  login: (eventId: string, password: string) => Promise<void>;
  logout: (eventId: string) => void;
  isEventAuthenticated: (eventId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [authenticatedEvents, setAuthenticatedEvents] = useState(readAuthenticatedEvents);

  // Stored here rather than in an effect: callers navigate right after, and the
  // route guard (src/routes/__root.tsx) must already see the new value.
  const update = (events: ReadonlySet<string>) => {
    storeAuthenticatedEvents(events);
    setAuthenticatedEvents(events);
  };

  const login = async (eventId: string, password: string) => {
    await verifyEventPassword(eventId, password);
    update(new Set([...readAuthenticatedEvents(), eventId]));
  };

  const logout = (eventId: string) => {
    cleanupEventListeners(queryClient, eventId);
    clearScoringStores(queryClient, eventId);
    queryClient.removeQueries({
      predicate: (query) => query.queryKey.includes(eventId),
    });
    update(new Set([...readAuthenticatedEvents()].filter((id) => id !== eventId)));
  };

  return (
    <AuthContext
      value={{
        login,
        logout,
        isEventAuthenticated: (eventId) => authenticatedEvents.has(eventId),
      }}
    >
      {children}
    </AuthContext>
  );
}

export function useAuth() {
  const context = use(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
