import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { describeError } from "@/lib/describeError";
import { dismissNotification, notifyError, NOTIFY_KEYS } from "@/lib/notify";
import { useEvent } from "@/contexts/EventContext";
import {
  buildDefaultAdjustmentValues,
  buildDefaultQuestionValues,
} from "@/evaluation/configHelpers";
import type { AdjustmentValueMap, QuestionValueMap } from "@/evaluation/scoringEngine";
import {
  clearEvaluationScores,
  loadJuryMarks,
  saveEvaluationScore,
  saveJuryEvaluationInputs,
  type JuryMarks,
} from "@/services/evaluationScores";
import { updateJuryProgress } from "@/services/jury";

/**
 * What the form shows is derived: the juror's own edit, else the stored mark,
 * else the config's default. The state belongs to one evaluation, see the key
 * in JuryScoringPanel.
 */

interface Participant {
  id: string;
  category: string;
  assignedQuestions?: number[];
}

interface UseJuryScoresProps {
  participant: Participant | null;
  juryId: string | null;
}

/** One write. `questionNumber` is null for the participant-level adjustments,
 * which are not tied to one question. */
type Mark =
  | { questionNumber: number; values: QuestionValueMap }
  | { questionNumber: null; values: AdjustmentValueMap };

export interface JuryScoreSaveError {
  questionNumber: number | null;
  message: string;
}

const SAVE_DEBOUNCE_MS = 500;

function withInput(
  values: QuestionValueMap,
  sectionId: string,
  inputId: string,
  value: number
): QuestionValueMap {
  return {
    ...values,
    [sectionId]: { ...values[sectionId], [inputId]: Math.max(0, value) },
  };
}

export const useJuryScores = ({ participant, juryId }: UseJuryScoresProps) => {
  const { currentEvent, evaluationConfig, isConnected } = useEvent();
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const assignedQuestions = participant?.assignedQuestions ?? [];
  const marksKey = [
    "juryMarks",
    currentEvent,
    juryId,
    participant?.id,
    participant?.category,
    assignedQuestions,
    evaluationConfig?.configVersion,
    evaluationConfig?.scoringFingerprint,
  ];
  const marksQuery = useQuery({
    queryKey: marksKey,
    queryFn: () => {
      if (!currentEvent || !juryId || !participant || !evaluationConfig) {
        throw new Error("Jury marks requested without an evaluation");
      }
      return loadJuryMarks({
        eventId: currentEvent,
        juryId,
        participant: { id: participant.id, category: participant.category, assignedQuestions },
        config: evaluationConfig,
      });
    },
    enabled:
      !!currentEvent &&
      !!juryId &&
      !!participant &&
      !!evaluationConfig &&
      assignedQuestions.length > 0,
    // Read again every time an evaluation is opened: the marks may have been
    // changed from another device since.
    gcTime: 0,
  });

  const [questionEdits, setQuestionEdits] = useState<Record<number, QuestionValueMap>>({});
  const [adjustmentEdit, setAdjustmentEdit] = useState<AdjustmentValueMap | null>(null);
  const [saveError, setSaveError] = useState<JuryScoreSaveError | null>(null);

  // Edits not yet confirmed by Firestore, keyed like `Mark.questionNumber`. An
  // entry survives a failed save, so concluding tries it again.
  const unsavedRef = useRef(
    new Map<number | null, { mark: Mark; timer: ReturnType<typeof setTimeout> }>()
  );

  const storedMarks = marksQuery.data;

  /**
   * Until the stored marks have been read the form shows zeros, and the first
   * edit would save those over the real marks. So the inputs stay locked, also
   * when reading has failed.
   */
  const isReady = storedMarks !== undefined;
  const loadError = isReady || !marksQuery.error ? null : describeError(marksQuery.error, t);

  useEffect(() => {
    if (loadError === null) {
      dismissNotification(NOTIFY_KEYS.juryScoreLoad);
      return;
    }
    console.error("Error loading jury marks:", loadError);
    notifyError({
      key: NOTIFY_KEYS.juryScoreLoad,
      title: t("jury.messages.loadFailedTitle"),
      description: t("jury.messages.loadFailedDesc"),
    });
  }, [loadError, t]);

  // The toast and the banner in the form must always agree.
  useEffect(() => {
    if (saveError === null) dismissNotification(NOTIFY_KEYS.juryScoreSave);
  }, [saveError]);

  const saveMutation = useMutation<void, Error, Mark>({
    // One at a time, so a slow save can never land after a newer one.
    scope: { id: "juryMarks" },
    mutationFn: async (mark) => {
      if (!participant || !juryId || !currentEvent || !evaluationConfig) {
        throw new Error("No evaluation to save marks for");
      }
      const target = {
        eventId: currentEvent,
        participantId: participant.id,
        juryId,
        categoryId: participant.category,
        config: evaluationConfig,
        assignedQuestions,
      };

      if (mark.questionNumber === null) {
        await saveJuryEvaluationInputs({ ...target, values: mark.values });
        return;
      }

      const pageNumber = assignedQuestions[mark.questionNumber - 1];
      if (!pageNumber) {
        throw new Error(`No page assigned for question ${mark.questionNumber}`);
      }
      await saveEvaluationScore({
        ...target,
        questionNumber: mark.questionNumber,
        pageNumber,
        values: mark.values,
      });
    },
    onSuccess: (_, mark) => {
      queryClient.setQueryData<JuryMarks>(marksKey, (stored) => {
        if (!stored) return stored;
        return mark.questionNumber === null
          ? { ...stored, adjustments: mark.values }
          : { ...stored, scores: { ...stored.scores, [mark.questionNumber]: mark.values } };
      });
      if (unsavedRef.current.get(mark.questionNumber)?.mark === mark) {
        unsavedRef.current.delete(mark.questionNumber);
      }
      // Only the failure of this mark is resolved; another one may still be
      // unsaved.
      setSaveError((current) =>
        current?.questionNumber === mark.questionNumber ? null : current
      );
    },
    onError: (error, mark) => {
      const message = describeError(error, t);
      console.error(
        mark.questionNumber === null
          ? "Error saving jury evaluation inputs:"
          : `Error saving scores for Q${mark.questionNumber}:`,
        error
      );
      setSaveError({ questionNumber: mark.questionNumber, message });
      notifyError({
        key: NOTIFY_KEYS.juryScoreSave,
        title: t("jury.messages.saveFailedTitle"),
        description:
          mark.questionNumber === null
            ? t("jury.messages.adjustmentSaveFailedDesc", { reason: message })
            : t("jury.messages.saveFailedDesc", {
                number: mark.questionNumber,
                reason: message,
              }),
      });
    },
  });

  // Deliberately not cancelled on unmount: the last edit is still saved when
  // the juror logs out or the organiser moves on.
  const scheduleSave = (mark: Mark) => {
    clearTimeout(unsavedRef.current.get(mark.questionNumber)?.timer);
    const timer = setTimeout(() => saveMutation.mutate(mark), SAVE_DEBOUNCE_MS);
    unsavedRef.current.set(mark.questionNumber, { mark, timer });
  };

  /** Saves what is still waiting for its debounce, or failed before. */
  const saveOutstanding = useEffectEvent(() => {
    unsavedRef.current.forEach(({ mark, timer }) => {
      clearTimeout(timer);
      saveMutation.mutate(mark);
    });
  });

  // What failed while the connection was gone goes through now that it is back.
  useEffect(() => {
    if (isConnected) saveOutstanding();
  }, [isConnected]);

  // A save takes a round trip, which the browser does not wait for when the page
  // goes away. So it starts at once, and the browser asks before leaving.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (unsavedRef.current.size === 0) return;
      saveOutstanding();
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  const getQuestionValues = (questionNumber: number): QuestionValueMap =>
    questionEdits[questionNumber] ??
    storedMarks?.scores[questionNumber] ??
    (evaluationConfig ? buildDefaultQuestionValues(evaluationConfig) : {});

  const adjustmentValues: AdjustmentValueMap =
    adjustmentEdit ??
    storedMarks?.adjustments ??
    (evaluationConfig ? buildDefaultAdjustmentValues(evaluationConfig) : {});

  const handleScoreChange = (
    questionNumber: number,
    questionTypeId: string,
    inputId: string,
    value: number
  ) => {
    const values = withInput(getQuestionValues(questionNumber), questionTypeId, inputId, value);
    setQuestionEdits((edits) => ({ ...edits, [questionNumber]: values }));
    scheduleSave({ questionNumber, values });
  };

  const handleAdjustmentChange = (adjustmentId: string, inputId: string, value: number) => {
    const values = withInput(adjustmentValues, adjustmentId, inputId, value);
    setAdjustmentEdit(values);
    scheduleSave({ questionNumber: null, values });
  };

  /**
   * Persists everything outstanding, plus the given question and the
   * adjustments even when untouched: concluding on an all-default question
   * records that as its score. Rejects if any write fails; otherwise resolves
   * to the question numbers it saved.
   */
  const saveAllMarks = async (questionNumber: number): Promise<number[]> => {
    const marks = new Map<number | null, Mark>([
      [questionNumber, { questionNumber, values: getQuestionValues(questionNumber) }],
      [null, { questionNumber: null, values: adjustmentValues }],
    ]);
    unsavedRef.current.forEach(({ mark, timer }, key) => {
      clearTimeout(timer);
      marks.set(key, mark);
    });
    await Promise.all(Array.from(marks.values(), (mark) => saveMutation.mutateAsync(mark)));
    return [...marks.keys()].filter((key) => key !== null);
  };

  return {
    getQuestionValues,
    adjustmentValues,
    storedScores: storedMarks?.scores ?? {},
    isReady,
    isSaving: saveMutation.isPending,
    handleScoreChange,
    handleAdjustmentChange,
    saveAllMarks,
    saveError,
    dismissSaveError: () => setSaveError(null),
    loadError,
    retryLoad: () => void marksQuery.refetch(),
  };
};

/**
 * Drawing new pages for a participant invalidates the marks given for the old
 * ones, so the open jury page deletes its own. This must fire for a REASSIGNMENT
 * only: moving to another participant also changes the pages on screen, and
 * clearing then would delete marks that are still valid.
 */
export const useClearMarksOnReassignment = ({ participant, juryId }: UseJuryScoresProps) => {
  const { currentEvent } = useEvent();
  const { t } = useTranslation();
  const participantId = participant?.id;
  const pages = participant?.assignedQuestions?.join(",") ?? "";
  const lastSeenRef = useRef<{ participantId: string; pages: string } | null>(null);

  useEffect(() => {
    // Between two participants, or before any page is drawn: nothing to compare.
    if (!currentEvent || !juryId || !participantId || !pages) return;

    const lastSeen = lastSeenRef.current;
    lastSeenRef.current = { participantId, pages };
    if (lastSeen?.participantId !== participantId || lastSeen.pages === pages) return;

    const clearMarks = async () => {
      try {
        await clearEvaluationScores(currentEvent, participantId, juryId);
        await updateJuryProgress(currentEvent, juryId, 1, false);
      } catch (error) {
        // A failed clear leaves scores keyed to the OLD assignment behind, so
        // the juror must know their re-scoring is starting from a dirty slate.
        console.error("Error clearing previous scores:", error);
        notifyError({
          key: NOTIFY_KEYS.juryScoreSave,
          title: t("jury.messages.clearFailedTitle"),
          description: t("jury.messages.clearFailedDesc", { reason: describeError(error, t) }),
        });
      }
    };
    void clearMarks();
  }, [currentEvent, juryId, participantId, pages, t]);
};
