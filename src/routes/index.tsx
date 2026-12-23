import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Users,
  MonitorPlay,
  Shuffle,
  Scale,
  Trophy,
  GraduationCap,
  BookOpen,
  Settings,
  LogOut,
  type LucideIcon,
} from "lucide-react";
import { MagicCard } from "@/components/shadcn/magic-card";
import { formatEventName } from "@/lib/formatEventName";
import { LazyBoundary } from "@/components/ui/LazyBoundary";
import { createLazyChunk } from "@/lib/lazyChunk";
import { cn } from "@/lib/utils";
import BlurIn from "@/components/shadcn/blur-in";
import { useTranslation } from "react-i18next";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/shadcn/button";
import { Card } from "@/components/shadcn/card";

const eventSelectorChunk = createLazyChunk(() =>
  import("@/components/ui/EventSelector").then((m) => ({
    default: m.EventSelector,
  }))
);

interface BentoItem {
  title: string;
  description: string;
  icon: LucideIcon;
  className: string;
  to?: "/big-screen" | "/randomizer" | "/jury" | "/participants" | "/admin" | "/quran-page";
}

function BentoTile({ item }: { item: BentoItem }) {
  return (
    <MagicCard
      className="h-full cursor-pointer shadow-none transition-shadow duration-300 group-hover/bento:shadow-xl"
      gradientColor="color-mix(in srgb, var(--primary) 30%, transparent)"
      gradientSize={200}
      gradientOpacity={0.15}
    >
      <div className="flex h-full flex-col justify-between p-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <item.icon className="h-5 w-5 text-muted-foreground transition-colors duration-300 group-hover:text-primary" />
            <span className="font-medium transition-colors duration-300 group-hover:text-primary">
              {item.title}
            </span>
          </div>
          <p className="text-sm text-muted-foreground line-clamp-2 transition-colors duration-300 group-hover:text-primary/80">
            {item.description}
          </p>
        </div>
      </div>
    </MagicCard>
  );
}

function Home() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { event } = Route.useSearch();
  const { roleIn, logout } = useAuth();

  const role = event ? roleIn(event) : null;
  const eventId = event && role ? event : null;

  const handleLogout = (loggedOutEvent: string) => {
    logout(loggedOutEvent);
    void navigate({ to: "/" });
  };

  const allItems: BentoItem[] = [
    {
      title: t("menu.bigScreen"),
      description: t("menu.bigScreenDesc"),
      icon: MonitorPlay,
      to: "/big-screen",
      className: "md:col-span-2 row-span-1",
    },
    {
      title: t("menu.randomizer"),
      description: t("menu.randomizerDesc"),
      icon: Shuffle,
      to: "/randomizer",
      className: "md:col-span-1 row-span-1",
    },
    {
      title: t("menu.jury"),
      description: t("menu.juryDesc"),
      icon: Scale,
      to: "/jury",
      className: "md:col-span-1 row-span-2",
    },
    {
      title: t("menu.participants"),
      description: t("menu.participantsDesc"),
      icon: Users,
      to: "/participants",
      className: "md:col-span-2 row-span-1",
    },
    {
      title: t("menu.admin"),
      description: t("menu.adminDesc"),
      icon: Settings,
      to: "/admin",
      className: "md:col-span-2 row-span-1",
    },
    {
      title: t("menu.quranPage"),
      description: t("menu.quranPageDesc"),
      icon: BookOpen,
      to: "/quran-page",
      className: "md:col-span-1 row-span-1",
    },
    {
      title: t("menu.competition"),
      description: t("menu.competitionDesc"),
      icon: Trophy,
      className: "md:col-span-1 row-span-1",
    },
    {
      title: t("menu.schools"),
      description: t("menu.schoolsDesc"),
      icon: GraduationCap,
      className: "md:col-span-1 row-span-1",
    },
    {
      title: t("menu.results"),
      description: t("menu.resultsDesc"),
      icon: BookOpen,
      className: "md:col-span-1 row-span-1",
    },
  ];
  const bentoItems =
    role === "juror"
      ? allItems.filter(({ to }) => to === "/jury" || to === "/big-screen" || to === "/quran-page")
      : allItems;

  return (
    <div className="min-h-screen bg-linear-to-b from-background to-muted p-6 md:p-12">
      <div className="mb-6 flex flex-wrap items-center justify-end gap-4 lg:fixed lg:right-4 lg:top-4 lg:z-50 lg:mb-0">
        <LanguageSwitcher />
        {eventId && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">
              {formatEventName(eventId)}
            </span>
            <Button
              variant="outline"
              size="sm"
              onMouseEnter={() => eventSelectorChunk.preload()}
              onFocus={() => eventSelectorChunk.preload()}
              onClick={() => handleLogout(eventId)}
              className="text-red-600 hover:text-red-700 border-red-200 hover:border-red-300"
            >
              <LogOut className="h-4 w-4 mr-1" />
              {t("jury.actions.logout")}
            </Button>
          </div>
        )}
      </div>

      <div className="max-w-7xl mx-auto space-y-8">
        <div className="space-y-2">
          <BlurIn
            word={eventId ? `${formatEventName(eventId)} - ${t("home.title")}` : t("home.title")}
            className="text-4xl font-bold tracking-tight md:text-4xl md:leading-normal"
            duration={0.25}
            variant={{
              hidden: { filter: "blur(8px)", opacity: 0 },
              visible: { filter: "blur(0px)", opacity: 1 },
            }}
          />
          <BlurIn
            word={eventId ? t("home.dashboard") : t("home.subtitle")}
            className="text-muted-foreground text-base md:text-base md:leading-normal"
            duration={0.25}
            variant={{
              hidden: { filter: "blur(4px)", opacity: 0 },
              visible: { filter: "blur(0px)", opacity: 1 },
            }}
          />
        </div>

        {eventId ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 auto-rows-[100px]">
            {bentoItems.map((item, index) => (
              <div
                key={item.title}
                style={{ animationDelay: `${index * 100}ms` }}
                className={cn(
                  "animate-fade-up group/bento transform transition-all duration-300 hover:scale-[1.02]",
                  item.className
                )}
              >
                {item.to ? (
                  <Link to={item.to} search={{ event: eventId }} className="block h-full rounded-xl">
                    <BentoTile item={item} />
                  </Link>
                ) : (
                  <BentoTile item={item} />
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="mb-8">
            <Card className="p-6">
              <h2 className="text-2xl font-semibold mb-4">🏆 {t("home.selectEvent.title")}</h2>
              <p className="text-gray-600 mb-6">
                {t("home.selectEvent.description")}
              </p>
              <LazyBoundary
                resetKey="home-event-selector"
                onRetry={() => eventSelectorChunk.reset()}
                loadingFallback={
                  <p className="text-sm text-muted-foreground">{t("eventSelector.loading")}</p>
                }
                render={() => {
                  const Selector = eventSelectorChunk.Component;
                  return <Selector />;
                }}
              />
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/")({
  component: Home,
});
