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

function PrewarmActiveParticipant() {
  useActiveParticipant();
  return null;
}

// Outside the board, which has a loading state of its own.
const RouteComponent = () => {
  const { evaluationConfigStatus } = useEvent();
  return (
    <>
      {evaluationConfigStatus === "loading" ? <PrewarmActiveParticipant /> : null}
      <EvaluationConfigGate>
        <LiveUpdatesBanner variant="audience" />
        <RandomizerAudience />
      </EvaluationConfigGate>
    </>
  );
};

export const Route = createFileRoute("/randomizer-audience")({
  component: RouteComponent,
});
