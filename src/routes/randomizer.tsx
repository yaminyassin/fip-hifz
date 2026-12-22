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
import type { Participant } from "@/models/models";
import { drawQuestions, type DrawProblems } from "@/services/questionDraw";

function DrawProblemsPanel({
  problems,
  categoryId,
  onRetry,
  onDismiss,
}: {
  problems: DrawProblems;
  categoryId: string;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      role="alert"
      data-testid="randomizer-generation-error"
      className="mb-6 rounded-lg border-2 border-red-400 bg-red-50 p-4 text-red-900"
    >
      <p className="text-lg font-semibold">{t("randomizer.messages.generationFailedTitle")}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
        {problems.noSlots && (
          <li>{t("randomizer.messages.noQuestionsToGenerate", { category: categoryId })}</li>
        )}
        {problems.unsavedQuestions.length > 0 && (
          <li>
            {t("randomizer.messages.questionsNotSaved", {
              questions: problems.unsavedQuestions.join(", "),
              count: problems.unsavedQuestions.length,
            })}
          </li>
        )}
        {problems.activeQuestionNotSet && (
          <li>{t("randomizer.messages.activeQuestionNotSet")}</li>
        )}
        {problems.previousQuestionsUnreadable && (
          <li>{t("randomizer.messages.previousQuestionsUnreadable")}</li>
        )}
      </ul>
      <div className="mt-4 flex gap-3">
        <Button onClick={onRetry} className="bg-[#61A8BB] text-[#FFFEFA] hover:bg-[#00838F]">
          {t("randomizer.messages.retryGeneration")}
        </Button>
        <Button variant="outline" onClick={onDismiss} className="text-red-900">
          {t("common.dismiss")}
        </Button>
      </div>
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
  // What is on show during the draw; afterwards the assigned pages are.
  const [drawnPages, setDrawnPages] = useState<readonly number[]>([]);

  const draw = useMutation({
    mutationFn: () =>
      drawQuestions({
        eventId,
        participantId: participant.id,
        slots: category.questionSlots,
        onProgress: setDrawnPages,
      }),
    retry: false,
    onError: (error) => console.error("Unexpected error while drawing questions:", error),
  });

  const pages = draw.isPending ? drawnPages : assignedPages(participant, category);
  const problems: DrawProblems | null = draw.isError
    ? {
        noSlots: false,
        previousQuestionsUnreadable: false,
        unsavedQuestions: category.questionSlots.map((_slot, index) => index + 1),
        activeQuestionNotSet: false,
      }
    : (draw.data ?? null);

  return (
    <>
      {problems && (
        <DrawProblemsPanel
          problems={problems}
          categoryId={participant.category}
          onRetry={() => draw.mutate()}
          onDismiss={() => draw.reset()}
        />
      )}

      <QuestionBoard
        categoryId={participant.category}
        assetRef={category.assetRef}
        pages={pages}
      />

      <div className="mt-6 md:mt-8 w-full flex justify-center">
        <Button
          onClick={() => draw.mutate()}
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
            t("randomizer.start")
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
        // Keyed: another participant has a draw of their own.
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

function PrewarmActiveParticipant() {
  useActiveParticipant();
  return null;
}

const RouteComponent = () => {
  const { evaluationConfigStatus } = useEvent();
  return (
    <>
      {evaluationConfigStatus === "loading" ? <PrewarmActiveParticipant /> : null}
      <EvaluationConfigGate>
        <Randomizer />
      </EvaluationConfigGate>
    </>
  );
};

export const Route = createFileRoute("/randomizer")({
  component: RouteComponent,
});
