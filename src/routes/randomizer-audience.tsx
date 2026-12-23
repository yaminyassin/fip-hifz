import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { EvaluationConfigGate } from "@/components/EvaluationConfigGate";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import {
  QuestionBoard,
  QuestionBoardLayout,
  QuestionBoardMessage,
} from "@/components/ui/QuestionBoard";
import { useEvent } from "@/contexts/EventContext";
import { assignedPages } from "@/evaluation/configHelpers";
import { useActiveParticipant } from "@/hooks/useActiveParticipant";
import { listenAhead } from "@/lib/live";
import { liveSources } from "@/services/liveSources";

function RandomizerAudience() {
  const { t } = useTranslation();
  const { evaluationConfig } = useEvent();
  const { data: participant, isLoading } = useActiveParticipant();
  const category = participant && evaluationConfig?.categories[participant.category];

  return (
    <QuestionBoardLayout isLoading={isLoading}>
      {participant ? (
        <QuestionBoard
          categoryId={participant.category}
          assetRef={category?.assetRef}
          pages={category ? assignedPages(participant, category) : []}
        />
      ) : (
        <QuestionBoardMessage>{t("randomizer.noParticipant")}</QuestionBoardMessage>
      )}
    </QuestionBoardLayout>
  );
}

const RouteComponent = () => (
  <EvaluationConfigGate>
    <LiveUpdatesBanner variant="audience" />
    <RandomizerAudience />
  </EvaluationConfigGate>
);

export const Route = createFileRoute("/randomizer-audience")({
  loaderDeps: ({ search }) => ({ event: search.event }),
  loader: listenAhead((eventId) => [liveSources.activeParticipant(eventId)]),
  component: RouteComponent,
});
