import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useEvent } from "@/contexts/EventContext";
import { useClearMarksOnReassignment, useJuryScores } from "@/hooks/useJuryScores";
import { useJuryNavigation } from "@/hooks/useJuryNavigation";
import { ScoreForm } from "@/components/ui/ScoreForm";
import { notifyError, NOTIFY_KEYS } from "@/lib/notify";
import type { Jury, Participant } from "@/models/models";

interface JuryScoringPanelProps {
  participant: Participant | null;
  juryMember: Jury | null;
  juryId: string | null;
}

/**
 * The hooks that read and write marks live here, below
 * `<EvaluationConfigGate>`, so nothing can be scored before the event's config
 * is ready.
 */
export function JuryScoringPanel({ participant, juryMember, juryId }: JuryScoringPanelProps) {
  const { evaluationConfig } = useEvent();
  // What a mark has to match to count. Not the whole config: a corrected label
  // does not make a mark invalid.
  const rules =
    evaluationConfig && `${evaluationConfig.configVersion}/${evaluationConfig.scoringFingerprint}`;
  useClearMarksOnReassignment({ participant, juryId });
  useNotifyOfNewRules(rules);

  // Another participant, juror, set of pages or set of rules is another
  // evaluation. The key remounts it, so no edit, pending save or selected tab
  // carries over.
  const evaluationKey = JSON.stringify([
    juryId,
    participant?.id,
    participant?.assignedQuestions,
    rules,
  ]);

  return (
    <JuryEvaluation
      key={evaluationKey}
      participant={participant}
      juryMember={juryMember}
      juryId={juryId}
    />
  );
}

/** Marks given under other rules do not count, so they are gone from the form.
 * The juror has to know why. */
function useNotifyOfNewRules(rules: string | null) {
  const { t } = useTranslation();
  const knownRulesRef = useRef(rules);

  useEffect(() => {
    if (rules === null || rules === knownRulesRef.current) return;
    const isFirst = knownRulesRef.current === null;
    knownRulesRef.current = rules;
    if (isFirst) return;
    notifyError({
      key: NOTIFY_KEYS.juryRules,
      title: t("jury.messages.rulesChangedTitle"),
      description: t("jury.messages.rulesChangedDesc"),
    });
  }, [rules, t]);
}

function JuryEvaluation({ participant, juryMember, juryId }: JuryScoringPanelProps) {
  const scores = useJuryScores({ participant, juryId });
  const navigation = useJuryNavigation({
    participant,
    juryMember,
    juryId,
    storedScores: scores.storedScores,
    loadError: scores.loadError,
    saveAllMarks: scores.saveAllMarks,
  });
  const { selectedQuestion, activeQuestionNumber } = navigation;

  return (
    <ScoreForm
      participant={participant}
      juryMember={juryMember}
      selectedQuestion={selectedQuestion}
      questionChangedExternally={navigation.questionChangedExternally}
      isViewingActiveQuestion={navigation.isViewingActiveQuestion}
      activeQuestionNumber={activeQuestionNumber}
      questionValues={scores.getQuestionValues(selectedQuestion)}
      adjustmentValues={scores.adjustmentValues}
      onScoreChange={(questionTypeId, inputId, value) =>
        scores.handleScoreChange(selectedQuestion, questionTypeId, inputId, value)
      }
      onAdjustmentChange={scores.handleAdjustmentChange}
      onQuestionChange={navigation.handleQuestionChange}
      onDone={() => void navigation.handleDone()}
      onGoToActiveQuestion={() => {
        if (activeQuestionNumber !== null) navigation.handleQuestionChange(activeQuestionNumber);
      }}
      isReady={scores.isReady}
      isSaving={scores.isSaving}
      saveError={scores.saveError}
      loadError={scores.loadError}
      finishError={navigation.finishError}
      onRetryLoad={scores.retryLoad}
      onDismissSaveError={scores.dismissSaveError}
      onDismissFinishError={navigation.dismissFinishError}
    />
  );
}
