import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { EvaluationConfigGate } from "@/components/EvaluationConfigGate";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import {
  QuestionBoard,
  QuestionBoardLayout,
  QuestionBoardMessage,
} from "@/components/ui/QuestionBoard";
import { useEvent } from "@/contexts/EventContext";
import { assignedPages } from "@/evaluation/configHelpers";
import type { EventCategoryDefinition } from "@/evaluation/types";
import { useActiveParticipant } from "@/hooks/useActiveParticipant";
import { describeError } from "@/lib/describeError";
import { listenAhead } from "@/lib/live";
import type { Participant } from "@/models/models";
import { liveSources } from "@/services/liveSources";
import { DrawConflictError, drawQuestions } from "@/services/questionDraw";

function DrawErrorPanel({ error, onDismiss }: { error: Error; onDismiss: () => void }) {
  const { t } = useTranslation();

  return (
    <div
      role="alert"
      data-testid="randomizer-generation-error"
      className="mb-6 rounded-lg border-2 border-red-400 bg-red-50 p-4 text-red-900"
    >
      <p className="text-lg font-semibold">{t("randomizer.messages.generationFailedTitle")}</p>
      <p className="mt-2">
        {error instanceof DrawConflictError
          ? t("randomizer.messages.changedElsewhere")
          : t("randomizer.messages.notSaved", { reason: describeError(error, t) })}
      </p>
      <Button variant="outline" onClick={onDismiss} className="mt-4 text-red-900">
        {t("common.dismiss")}
      </Button>
    </div>
  );
}

function QuestionDraw({
  eventId,
  participant,
  category,
}: {
  eventId: string;
  participant: Participant;
  category: EventCategoryDefinition;
}) {
  const { t } = useTranslation();
  const [drawnPages, setDrawnPages] = useState<readonly number[]>([]);

  const draw = useMutation({
    mutationFn: () =>
      drawQuestions({
        eventId,
        participant,
        slots: category.questionSlots,
        onReveal: setDrawnPages,
      }),
    onError: (error) => console.error("Error drawing questions:", error),
  });

  const pages = draw.isPending ? drawnPages : assignedPages(participant, category);
  const existingPages = (participant.assignedQuestions ?? []).filter((page) => page > 0);

  const handleDraw = () => {
    if (
      existingPages.length > 0 &&
      !window.confirm(
        t("randomizer.confirmRedraw", { name: participant.name, pages: existingPages.join(", ") })
      )
    ) {
      return;
    }
    draw.mutate();
  };

  return (
    <>
      {draw.error && <DrawErrorPanel error={draw.error} onDismiss={() => draw.reset()} />}

      <QuestionBoard
        categoryId={participant.category}
        assetRef={category.assetRef}
        pages={pages}
      />

      <div className="mt-6 md:mt-8 w-full flex justify-center">
        <Button
          onClick={handleDraw}
          disabled={draw.isPending || category.questionCount === 0}
          size="lg"
          className="bg-[#61A8BB] hover:bg-[#00838F] text-[#FFFEFA] text-2xl py-3 px-6 sm:px-8 rounded-lg shadow-md hover:shadow-lg transition-all duration-150 ease-in-out transform hover:scale-105 focus:outline-hidden focus:ring-2 focus:ring-[#007C8A]/50 min-w-[150px] sm:min-w-[200px]"
        >
          {draw.isPending ? (
            <>
              <Loader2 className="mr-3 h-5 w-5 animate-spin" aria-hidden="true" />
              {t("randomizer.generatingAll")}
            </>
          ) : (
            t(existingPages.length > 0 ? "randomizer.drawAgain" : "randomizer.start")
          )}
        </Button>
      </div>
    </>
  );
}

function Randomizer() {
  const { t } = useTranslation();
  const { currentEvent, evaluationConfig } = useEvent();
  const { data: participant, isLoading } = useActiveParticipant();
  const category = participant && evaluationConfig?.categories[participant.category];

  return (
    <QuestionBoardLayout isLoading={isLoading} notice={<LiveUpdatesBanner />}>
      {!participant || !currentEvent ? (
        <QuestionBoardMessage>{t("randomizer.noParticipant")}</QuestionBoardMessage>
      ) : category ? (
        <QuestionDraw
          key={participant.id}
          eventId={currentEvent}
          participant={participant}
          category={category}
        />
      ) : (
        <QuestionBoardMessage tone="error">
          {t(
            "randomizer.messages.unknownCategory",
            'Participant category "{{category}}" is not defined in this event\'s config.',
            { category: participant.category }
          )}
        </QuestionBoardMessage>
      )}
    </QuestionBoardLayout>
  );
}

const RouteComponent = () => (
  <EvaluationConfigGate>
    <Randomizer />
  </EvaluationConfigGate>
);

export const Route = createFileRoute("/randomizer")({
  loaderDeps: ({ search }) => ({ event: search.event }),
  loader: listenAhead((eventId) => [liveSources.activeParticipant(eventId)]),
  component: RouteComponent,
});
