import { createContext, use, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { readEventRoles, storeEventRoles, type EventRoles } from "@/lib/eventIdentity";
import { closeLive } from "@/lib/live";
import { joinEvent, type EventRole } from "@/services/eventAccess";

interface AuthContextType {
  login: (eventId: string, code: string) => Promise<void>;
  logout: (eventId: string) => void;
  roleIn: (eventId: string) => EventRole | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [roles, setRoles] = useState(readEventRoles);

  // Stored here rather than in an effect: callers navigate right after, and the
  // route guard (src/routes/__root.tsx) must already see the new value.
  const update = (next: EventRoles) => {
    storeEventRoles(next);
    setRoles(next);
  };

  const login = async (eventId: string, code: string) => {
    const role = await joinEvent(eventId, code);
    update({ ...readEventRoles(), [eventId]: role });
  };

  const logout = (eventId: string) => {
    closeLive(eventId);
    queryClient.removeQueries({
      predicate: (query) => query.queryKey.includes(eventId),
    });
    update({ ...readEventRoles(), [eventId]: undefined });
  };

  return (
    <AuthContext
      value={{
        login,
        logout,
        roleIn: (eventId) => roles[eventId] ?? null,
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
