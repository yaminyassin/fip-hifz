import {
  Link,
  Outlet,
  createRootRoute,
  redirect,
  type SearchSchemaInput,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Toaster } from "@/components/shadcn/toaster";
import { EventProvider } from "@/contexts/EventContext";
import { readAuthenticatedEvents, readLastEvent } from "@/lib/eventIdentity";

interface RootSearch {
  /** The event every page works on, e.g. /admin?event=demo-2026. */
  event?: string;
}

export const Route = createRootRoute({
  validateSearch: ({ event }: { event?: unknown } & SearchSchemaInput): RootSearch => {
    // The router reads ?event=2026 as a number.
    const eventId = typeof event === "number" ? String(event) : event;
    return typeof eventId === "string" && eventId !== "" ? { event: eventId } : {};
  },
  beforeLoad: ({ location, search }) => {
    const isHome = location.pathname === "/";
    if (!search.event) {
      // Home is where an event is chosen. Every other page goes on with the last
      // one, never with a default: without one, the page says that none is selected.
      const lastEvent = isHome ? null : readLastEvent();
      if (!lastEvent) return;
      throw redirect({ to: location.pathname, search: { event: lastEvent }, replace: true });
    }

    const isAuthenticated = readAuthenticatedEvents().has(search.event);
    if (location.pathname === "/login") {
      if (isAuthenticated) throw redirect({ to: "/", search: { event: search.event } });
    } else if (!isHome && !isAuthenticated) {
      throw redirect({ to: "/login", search: { event: search.event } });
    }
  },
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

function RootLayout() {
  const { event } = Route.useSearch();
  return (
    <EventProvider currentEvent={event ?? null}>
      <Outlet />
      <Toaster />
    </EventProvider>
  );
}
