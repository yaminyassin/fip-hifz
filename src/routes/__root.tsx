import {
  Link,
  Outlet,
  createRootRoute,
  redirect,
  useNavigate,
  type SearchSchemaInput,
} from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import { Toaster } from "@/components/shadcn/toaster";
import { EventProvider } from "@/contexts/EventContext";
import { useAuth } from "@/hooks/useAuth";
import { useLiveRefused } from "@/hooks/useLive";
import { readEventRoles, readLastEvent } from "@/lib/eventIdentity";
import { listenAhead } from "@/lib/live";
import { liveSources } from "@/services/liveSources";

interface RootSearch {
  event?: string;
}

const ORGANISER_PAGES = new Set(["/admin", "/randomizer", "/participants"]);

export const Route = createRootRoute({
  validateSearch: ({ event }: { event?: unknown } & SearchSchemaInput): RootSearch => {
    const eventId = typeof event === "number" ? String(event) : event;
    return typeof eventId === "string" && eventId !== "" ? { event: eventId } : {};
  },
  loaderDeps: ({ search }) => ({ event: search.event }),
  beforeLoad: ({ location, search }) => {
    const isHome = location.pathname === "/";
    if (!search.event) {
      // Home is where an event is chosen. Every other page goes on with the last
      // one, never with a default: without one, the page says that none is selected.
      const lastEvent = isHome ? null : readLastEvent();
      if (!lastEvent) return;
      throw redirect({ to: location.pathname, search: { event: lastEvent }, replace: true });
    }

    const role = readEventRoles()[search.event];
    if (location.pathname === "/login") {
      if (role) throw redirect({ to: "/", search: { event: search.event } });
    } else if (!isHome && !role) {
      throw redirect({ to: "/login", search: { event: search.event } });
    } else if (role === "juror" && ORGANISER_PAGES.has(location.pathname)) {
      throw redirect({ to: "/", search: { event: search.event } });
    }
  },
  loader: listenAhead((eventId) => [liveSources.evaluationConfig(eventId)]),
  component: RootLayout,
  notFoundComponent: NotFound,
});

function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-2xl font-semibold">{t("error.pageNotFound")}</h1>
      <Link to="/" search={(search) => search} className="text-primary underline">
        {t("error.backHome")}
      </Link>
    </div>
  );
}

/** The code was replaced since this tab logged in: ask for the new one. */
function useLogoutWhenRefused(event: string | null) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const isRefused = useLiveRefused(event);

  const leave = useEffectEvent(() => {
    if (!event) return;
    logout(event);
    void navigate({ to: "/login", search: { event } });
  });
  useEffect(() => {
    if (isRefused) leave();
  }, [isRefused]);
}

function RootLayout() {
  const { event } = Route.useSearch();
  useLogoutWhenRefused(event ?? null);
  return (
    <EventProvider currentEvent={event ?? null}>
      <Outlet />
      <Toaster />
    </EventProvider>
  );
}
