import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { JuryTable } from "@/components/ui/JuryTable";
import { FloatingAdminPanel } from "@/components/ui/FloatingAdminPanel";
import { ParticipantStatusTable } from "@/components/ui/ParticipantStatusTable";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import { Card } from "@/components/shadcn/card";
import { useTranslation } from "react-i18next";
import { AccessCodesCard } from "@/components/ui/AccessCodes";
import { useEvent } from "@/contexts/EventContext";
import { Button } from "@/components/shadcn/button";
import { LazyBoundary } from "@/components/ui/LazyBoundary";
import { createLazyChunk, scheduleIdlePreload } from "@/lib/lazyChunk";
import { listenAhead } from "@/lib/live";
import { liveSources } from "@/services/liveSources";

const participantManagementChunk = createLazyChunk(() =>
  import("@/components/ui/ParticipantManagement").then((m) => ({
    default: m.ParticipantManagement,
  }))
);
const juryManagementChunk = createLazyChunk(() =>
  import("@/components/ui/JuryManagement").then((m) => ({
    default: m.JuryManagement,
  }))
);
const performanceMonitorChunk = createLazyChunk(() =>
  import("@/components/ui/PerformanceMonitor").then((m) => ({
    default: m.PerformanceMonitor,
  }))
);
const eventSelectorChunk = createLazyChunk(() =>
  import("@/components/ui/EventSelector").then((m) => ({
    default: m.EventSelector,
  }))
);
const configEditorChunk = createLazyChunk(() =>
  import("@/components/config-editor/ConfigEditor").then((m) => ({
    default: m.ConfigEditor,
  }))
);

const ADMIN_TAB_CHUNKS = [
  participantManagementChunk,
  juryManagementChunk,
  performanceMonitorChunk,
  eventSelectorChunk,
  configEditorChunk,
];

export const Route = createFileRoute("/admin")({
  loaderDeps: ({ search }) => ({ event: search.event }),
  loader: listenAhead((eventId) => [
    liveSources.participants(eventId),
    liveSources.juryMembers(eventId),
  ]),
  component: AdminPanel,
});

function AdminPanel() {
  const { t } = useTranslation();
  const { currentEvent } = useEvent();
  const [activeTab, setActiveTab] = useState<
    "control" | "participants" | "jury" | "performance" | "events" | "evaluation"
  >("control");

  useEffect(() => scheduleIdlePreload(ADMIN_TAB_CHUNKS), []);

  const resetActiveTabChunk = () => {
    if (activeTab === "participants") participantManagementChunk.reset();
    else if (activeTab === "jury") juryManagementChunk.reset();
    else if (activeTab === "performance") performanceMonitorChunk.reset();
    else if (activeTab === "evaluation") configEditorChunk.reset();
    else if (activeTab === "events") eventSelectorChunk.reset();
  };

  return (
    <div className="container mx-auto px-4 pt-4 pb-72 sm:px-8 sm:pt-8 space-y-8 relative">
      <h1 className="text-3xl font-bold mb-8">{t("admin.title")}</h1>
      <LiveUpdatesBanner />

      <div className="border-b">
        <div className="flex flex-wrap gap-2 pb-2 sm:gap-4">
          <Button
            variant={activeTab === "control" ? "default" : "outline"}
            onClick={() => setActiveTab("control")}
            className={`pb-2 ${activeTab === "control" ? "border-2 border-primary shadow-xs" : "border-2"}`}
          >
            {t("admin.tabs.control")}
          </Button>
          <Button
            variant={activeTab === "participants" ? "default" : "outline"}
            onMouseEnter={() => participantManagementChunk.preload()}
            onFocus={() => participantManagementChunk.preload()}
            onClick={() => setActiveTab("participants")}
            className={`pb-2 ${activeTab === "participants" ? "border-2 border-primary shadow-xs" : "border-2"}`}
          >
            {t("admin.tabs.participants")}
          </Button>
          <Button
            variant={activeTab === "jury" ? "default" : "outline"}
            onMouseEnter={() => juryManagementChunk.preload()}
            onFocus={() => juryManagementChunk.preload()}
            onClick={() => setActiveTab("jury")}
            className={`pb-2 ${activeTab === "jury" ? "border-2 border-primary shadow-xs" : "border-2"}`}
          >
            {t("admin.tabs.jury")}
          </Button>
          <Button
            variant={activeTab === "performance" ? "default" : "outline"}
            onMouseEnter={() => performanceMonitorChunk.preload()}
            onFocus={() => performanceMonitorChunk.preload()}
            onClick={() => setActiveTab("performance")}
            className={`pb-2 ${activeTab === "performance" ? "border-2 border-primary shadow-xs" : "border-2"}`}
          >
            {t("admin.tabs.performance")}
          </Button>
          <Button
            variant={activeTab === "events" ? "default" : "outline"}
            onMouseEnter={() => eventSelectorChunk.preload()}
            onFocus={() => eventSelectorChunk.preload()}
            onClick={() => setActiveTab("events")}
            className={`pb-2 ${activeTab === "events" ? "border-2 border-primary shadow-xs" : "border-2"}`}
          >
            {t("admin.tabs.events")}
          </Button>
          {/* The one admin surface that must work WITHOUT a valid config —
              it is how a fail-closed event gets repaired. */}
          <Button
            variant={activeTab === "evaluation" ? "default" : "outline"}
            onMouseEnter={() => configEditorChunk.preload()}
            onFocus={() => configEditorChunk.preload()}
            onClick={() => setActiveTab("evaluation")}
            className={`pb-2 ${activeTab === "evaluation" ? "border-2 border-primary shadow-xs" : "border-2"}`}
            data-testid="admin-tab-evaluation"
          >
            {t("admin.tabs.evaluation")}
          </Button>
        </div>
      </div>

      {activeTab === "control" ? (
        <div className="grid grid-cols-1 gap-8">
          <Card className="p-6">
            <h2 className="text-2xl font-semibold mb-6">
              {t("admin.juryStatus")}
            </h2>
            <JuryTable />
          </Card>

          <Card className="p-6">
            <h2 className="text-2xl font-semibold mb-6">
              {t("admin.participantStatus")}
            </h2>
            <ParticipantStatusTable />
          </Card>
        </div>
      ) : (
        <LazyBoundary
          resetKey={activeTab}
          onRetry={resetActiveTabChunk}
          loadingFallback={
            <Card className="p-6 text-sm text-muted-foreground">
              {t("common.loading")}
            </Card>
          }
          render={() => {
            if (activeTab === "participants") {
              const Tab = participantManagementChunk.Component;
              return (
                <Card className="p-6">
                  <Tab />
                </Card>
              );
            }
            if (activeTab === "jury") {
              const Tab = juryManagementChunk.Component;
              return (
                <Card className="p-6">
                  <Tab />
                </Card>
              );
            }
            if (activeTab === "performance") {
              const Tab = performanceMonitorChunk.Component;
              return (
                <Card className="p-6">
                  <Tab />
                </Card>
              );
            }
            if (activeTab === "evaluation") {
              const Tab = configEditorChunk.Component;
              return (
                <Card className="p-6">
                  <Tab />
                </Card>
              );
            }
            const Tab = eventSelectorChunk.Component;
            return (
              <div className="max-w-2xl mx-auto space-y-6">
                {currentEvent && <AccessCodesCard eventId={currentEvent} />}
                {/* The rules only accept a new event from the organiser of another. */}
                <Tab showAddEvent={currentEvent !== null} />
              </div>
            );
          }}
        />
      )}

      <FloatingAdminPanel />
    </div>
  );
}
