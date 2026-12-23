import { useEffect, useEffectEvent, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { updateJury, updateJuryProgress } from "../services/jury";
import { useEvent } from "../contexts/EventContext";
import { describeError } from "@/lib/describeError";
import { dismissNotification, notifyError, NOTIFY_KEYS } from "@/lib/notify";
import type { QuestionValueMap } from "@/evaluation/scoringEngine";
import type { Jury, Participant } from "@/models/models";

export type JuryFinishError =
  | { kind: "incomplete"; missingQuestions: number[] }
  | { kind: "failed"; message: string };

/**
 * The question numbers without a stored score. How many there are comes from
 * the category, not from the assigned pages. A score of all zeros is a score.
 */
export function findUnscoredQuestions(
  categoryQuestionCount: number,
  persistedScores: Readonly<Record<number, unknown>>,
  alsoScored: readonly number[] = []
): number[] {
  const scored = new Set<number>(alsoScored);
  for (const [key, value] of Object.entries(persistedScores)) {
    if (value === undefined || value === null) continue;
    const questionNumber = Number(key);
    if (Number.isInteger(questionNumber)) scored.add(questionNumber);
  }

  const missing: number[] = [];
  for (let questionNumber = 1; questionNumber <= categoryQuestionCount; questionNumber++) {
    if (!scored.has(questionNumber)) missing.push(questionNumber);
  }
  return missing;
}

interface UseJuryNavigationProps {
  participant: Participant | null;
  juryMember: Jury | null;
  juryId: string | null;
  storedScores: Record<number, QuestionValueMap>;
  loadError: string | null;
  saveAllMarks: (questionNumber: number) => Promise<number[]>;
}

function findActiveQuestionNumber(participant: Participant | null): number | null {
  if (!participant?.activeQuestion) return null;
  const index = participant.assignedQuestions?.indexOf(participant.activeQuestion) ?? -1;
  return index === -1 ? null : index + 1;
}

export const useJuryNavigation = ({
  participant,
  juryMember,
  juryId,
  storedScores,
  loadError,
  saveAllMarks,
}: UseJuryNavigationProps) => {
  const { currentEvent, evaluationConfig } = useEvent();
  const { t } = useTranslation();
  const activeQuestionNumber = findActiveQuestionNumber(participant);

  const [selectedQuestion, setSelectedQuestion] = useState(activeQuestionNumber ?? 1);
  const [questionChangedExternally, setQuestionChangedExternally] = useState(false);
  const [finishError, setFinishError] = useState<JuryFinishError | null>(null);

  const [followedQuestion, setFollowedQuestion] = useState(activeQuestionNumber);
  if (activeQuestionNumber !== null && activeQuestionNumber !== followedQuestion) {
    setFollowedQuestion(activeQuestionNumber);
    setSelectedQuestion(activeQuestionNumber);
    setQuestionChangedExternally(followedQuestion !== null);
  }

  useEffect(() => {
    if (!questionChangedExternally) return;
    const timer = setTimeout(() => setQuestionChangedExternally(false), 3000);
    return () => clearTimeout(timer);
  }, [questionChangedExternally, followedQuestion]);

  const reportProgress = useEffectEvent((currentQuestion: number) => {
    if (!currentEvent || !juryId || !juryMember) return;
    if (juryMember.hasFinishedEvaluating || juryMember.currentQuestion === currentQuestion) return;
    updateJury(currentEvent, juryId, { currentQuestion }).catch((error) => {
      console.error("Error reporting jury progress:", error);
    });
  });
  const hasJuryMember = juryMember !== null;
  useEffect(() => {
    if (hasJuryMember) reportProgress(selectedQuestion);
  }, [hasJuryMember, selectedQuestion]);

  const finishMutation = useMutation({
    mutationFn: async (questionCount: number) => {
      if (!currentEvent || !juryId) throw new Error("No jury session to conclude");
      await updateJuryProgress(currentEvent, juryId, questionCount, true);
    },
  });

  const dismissFinishError = () => {
    setFinishError(null);
    dismissNotification(NOTIFY_KEYS.juryFinish);
  };

  useEffect(() => () => dismissNotification(NOTIFY_KEYS.juryFinish), []);

  const handleQuestionChange = (questionNumber: number) => {
    setSelectedQuestion(questionNumber);
    setQuestionChangedExternally(false);
  };

  const failFinish = (message: string) => {
    setFinishError({ kind: "failed", message });
    notifyError({
      key: NOTIFY_KEYS.juryFinish,
      title: t("jury.messages.finishBlockedTitle"),
      description: t("jury.messages.finishFailedDesc", { reason: message }),
    });
  };

  /**
   * For the ranking there is no way back from this, so every mark has to be
   * saved and every question scored first.
   */
  const handleDone = async () => {
    if (!participant?.assignedQuestions || !juryId) return;

    dismissFinishError();

    // The button is disabled as well, but saving here would put zeros over the
    // stored marks.
    if (loadError !== null) {
      console.error("Cannot conclude evaluation: stored scores unreadable:", loadError);
      failFinish(loadError);
      return;
    }

    const category = evaluationConfig?.categories[participant.category];
    if (!category) {
      const message = t("jury.messages.unknownCategory", { category: participant.category });
      console.error("Cannot conclude evaluation:", message);
      failFinish(message);
      return;
    }

    let savedQuestions: number[];
    try {
      savedQuestions = await saveAllMarks(selectedQuestion);
    } catch (error) {
      console.error("Error saving scores while concluding evaluation:", error);
      failFinish(describeError(error, t));
      return;
    }

    const missingQuestions = findUnscoredQuestions(
      category.questionCount,
      storedScores,
      savedQuestions
    );
    if (missingQuestions.length > 0) {
      console.error(
        `Refusing to conclude evaluation: questions ${missingQuestions.join(", ")} have no saved score`
      );
      setFinishError({ kind: "incomplete", missingQuestions });
      notifyError({
        key: NOTIFY_KEYS.juryFinish,
        title: t("jury.messages.finishBlockedTitle"),
        description: t("jury.messages.finishBlockedDesc", {
          questions: missingQuestions.join(", "),
          count: missingQuestions.length,
        }),
      });
      return;
    }

    try {
      await finishMutation.mutateAsync(category.questionCount);
    } catch (error) {
      console.error("Error marking the evaluation finished:", error);
      failFinish(describeError(error, t));
    }
  };

  return {
    selectedQuestion,
    questionChangedExternally,
    isViewingActiveQuestion:
      activeQuestionNumber === null || selectedQuestion === activeQuestionNumber,
    activeQuestionNumber,
    handleQuestionChange,
    handleDone,
    // The juror's document already says so, but only on this device.
    isFinishing: finishMutation.isPending,
    finishError,
    dismissFinishError,
  };
};
