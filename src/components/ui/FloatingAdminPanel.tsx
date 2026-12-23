import { Button } from "@/components/shadcn/button";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, CheckCircle2 } from "lucide-react";
import { useJuryMembers } from "@/hooks/useJuryMembers";
import { useParticipantsList } from "@/hooks/useParticipantsList";
import { useMutation } from "@tanstack/react-query";
import {
  markParticipantDone,
  ParticipantChangedError,
  updateActiveQuestion,
} from "@/services/participants";
import { useEvent } from "@/contexts/EventContext";
import { cn } from "@/lib/utils";
import { describeError } from "@/lib/describeError";
import { NOTIFY_KEYS, notifyError } from "@/lib/notify";
import { Card } from "@/components/shadcn/card";

export function FloatingAdminPanel() {
  const { t } = useTranslation();
  const { data: participants = [] } = useParticipantsList();
  const { data: juryMembers } = useJuryMembers();
  const activeParticipant = participants.find((participant) => participant.isActive) ?? null;
  const { currentEvent } = useEvent();

  const notifyFailure = (error: Error) => {
    console.error("Error updating the active participant:", error);
    const name = activeParticipant?.name ?? "";
    notifyError({
      key: NOTIFY_KEYS.participantSave,
      title: t("admin.participants.updateFailedTitle"),
      description:
        error instanceof ParticipantChangedError
          ? t("admin.participants.changedElsewhere")
          : t("admin.participants.updateFailedDesc", { name, reason: describeError(error, t) }),
    });
  };

  const updateActiveQuestionMutation = useMutation({
    mutationFn: async ({
      participantId,
      pageNumber,
    }: {
      participantId: string;
      pageNumber: number;
    }) => {
      if (!currentEvent) throw new Error("No event selected");
      await updateActiveQuestion(currentEvent, participantId, pageNumber);
    },
    onError: notifyFailure,
  });

  const markParticipantDoneMutation = useMutation({
    mutationFn: async (participantId: string) => {
      if (!currentEvent) throw new Error("No event selected");
      await markParticipantDone(currentEvent, participantId);
    },
    onError: notifyFailure,
  });

  if (!activeParticipant) return null;

  const { id: participantId, isDone, activeQuestion } = activeParticipant;
  const questions = activeParticipant.assignedQuestions ?? [];
  const currentIndex = questions.indexOf(activeQuestion);
  const prevPage = questions[currentIndex - 1];
  const nextPage = questions[currentIndex + 1];

  const handleMarkDone = () => {
    const unfinished = juryMembers?.filter((jury) => jury.isActive && !jury.hasFinishedEvaluating);
    if (
      unfinished?.length &&
      !window.confirm(
        t("admin.participants.confirmDoneUnfinished", {
          name: activeParticipant.name,
          jurors: unfinished.map(({ name }) => name).join(", "),
        })
      )
    ) {
      return;
    }
    markParticipantDoneMutation.mutate(participantId);
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 w-96 max-w-[calc(100vw-2rem)]">
      <Card className="p-4 bg-background/95 backdrop-blur-xs shadow-lg">
        <div className="mb-4 pb-4 border-b">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-lg">
              {activeParticipant.name || t("common.unnamed")}
            </h3>
            <span
              className={cn(
                "px-2 py-1 rounded-full text-xs font-medium",
                isDone
                  ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200"
                  : "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
              )}
            >
              {isDone ? t("common.completed") : t("common.active")}
            </span>
          </div>
          <div className="text-sm text-muted-foreground space-y-1">
            <div>
              {t("admin.participant.category")}:{" "}
              {activeParticipant.category || "-"}
            </div>
            <div>
              {t("admin.participant.age")}: {activeParticipant.age || "-"}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between mb-2">
            <h4 className="font-medium">{t("admin.sceneControl")}</h4>
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 hover:text-red-700"
              onClick={handleMarkDone}
              disabled={markParticipantDoneMutation.isPending || !juryMembers}
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />
              {t("common.markDone")}
            </Button>
          </div>

          <div className="flex items-center justify-between bg-muted/50 p-2 rounded-md">
            <Button
              variant="outline"
              size="icon"
              aria-label={t("admin.actions.prevQuestion")}
              onClick={() =>
                updateActiveQuestionMutation.mutate({ participantId, pageNumber: prevPage })
              }
              disabled={
                prevPage === undefined || updateActiveQuestionMutation.isPending
              }
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>

            <div className="flex flex-col items-center px-3">
              <span className="text-sm font-medium">
                {t("admin.question")} {currentIndex + 1} / {questions.length}
              </span>
              <span className="text-xs text-muted-foreground">
                {t("admin.page")} {activeQuestion}
              </span>
            </div>

            <Button
              variant="outline"
              size="icon"
              aria-label={t("admin.actions.nextQuestion")}
              onClick={() =>
                updateActiveQuestionMutation.mutate({ participantId, pageNumber: nextPage })
              }
              disabled={
                nextPage === undefined || updateActiveQuestionMutation.isPending
              }
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
