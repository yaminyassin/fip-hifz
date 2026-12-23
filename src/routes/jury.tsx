import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useActiveParticipant } from "../hooks/useActiveParticipant";
import { useJuryAuth } from "../hooks/useJuryAuth";
import { JuryLogin } from "../components/ui/JuryLogin";
import { JuryHeader } from "../components/ui/JuryHeader";
import { JuryScoringPanel } from "@/components/ui/JuryScoringPanel";
import { EvaluationConfigGate } from "@/components/EvaluationConfigGate";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import { JuryQuranSheet } from "@/components/ui/JuryQuranSheet";
import { useEvent } from "@/contexts/EventContext";
import { readJurySession } from "@/lib/eventIdentity";
import { listenAhead } from "@/lib/live";
import { liveSources } from "@/services/liveSources";

function RouteComponent() {
  const { currentEvent } = useEvent();
  return <JuryStation key={currentEvent} />;
}

function JuryStation() {
  const { t } = useTranslation();
  const { data: participant } = useActiveParticipant();

  const {
    isAuthenticated,
    isChecking,
    juryId,
    juryMember,
    handleLogin,
    handleLogout,
  } = useJuryAuth();

  if (isChecking) {
    return (
      <div
        role="status"
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-muted/40 p-4 text-sm text-muted-foreground"
      >
        <LiveUpdatesBanner />
        {t("jury.login.checking")}
      </div>
    );
  }

  if (!isAuthenticated) {
    return <JuryLogin onLogin={handleLogin} />;
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-400">
      <JuryHeader
        participant={participant || null}
        juryMember={juryMember || null}
        onLogout={handleLogout}
      />

      <div className="flex flex-row px-4 grow">
        <div className="flex flex-col w-full">
          <div className="p-4 space-y-4 grow">
            <LiveUpdatesBanner />
            <EvaluationConfigGate>
              <JuryScoringPanel
                participant={participant || null}
                juryMember={juryMember || null}
                juryId={juryId}
              />
            </EvaluationConfigGate>
          </div>
        </div>
      </div>

      <JuryQuranSheet participant={participant || null} />
    </div>
  );
}

export const Route = createFileRoute("/jury")({
  loaderDeps: ({ search }) => ({ event: search.event }),
  loader: listenAhead((eventId) => {
    const juryId = readJurySession(eventId);
    return [
      liveSources.activeParticipant(eventId),
      juryId ? liveSources.juror(eventId, juryId) : liveSources.juryMembers(eventId),
    ];
  }),
  component: RouteComponent,
});
