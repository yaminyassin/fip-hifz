import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { useEvent } from "@/contexts/EventContext";
import { useParticipantsList } from "@/hooks/useParticipantsList";
import type { Participant } from "@/models/models";
import { draftFromConfig, emptyDraft, type ConfigDraft } from "@/evaluation/configDraft";
import { collectConfigIds } from "@/evaluation/configIds";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";
import {
  countEvaluationDocs,
  evaluateEditGuard,
  lockConfig,
  publishRevision,
  type EditGuardVerdict,
} from "@/services/eventProvisioning";
import { describeError } from "@/lib/describeError";
import { NOTIFY_KEYS, notifyError, notifySuccess } from "@/lib/notify";
import { registerConfigEditorTranslations } from "@/locales/loadConfigEditorTranslations";
import { useConfigEditor } from "./useConfigEditor";
import { CategoriesSection, QuestionTypesSection, ScoringSection } from "./sections";
import { AdjustmentsSection, OverrideRulesSection } from "./rulesSections";
import { TextField } from "./fields";

registerConfigEditorTranslations();

type Step = "scoring" | "questionTypes" | "categories" | "rules" | "adjustments";

const STEPS: Step[] = [
  "scoring",
  "questionTypes",
  "categories",
  "rules",
  "adjustments",
];

interface PublishRequest {
  eventId: string;
  draft: ConfigDraft;
  published: EventEvaluationConfigV2;
  candidate: EventEvaluationConfigV2;
  participants: Participant[];
  /** The operator accepted that recorded scores become invalid. */
  acceptRescore: boolean;
}

type PublishOutcome =
  | Exclude<EditGuardVerdict, { kind: "allow" }>
  | { kind: "published"; config: EventEvaluationConfigV2 };

/** Publishes a draft, unless the edit guard objects: then nothing is written and
 * its verdict comes back instead. */
async function publishDraft({
  eventId,
  draft,
  published,
  candidate,
  participants,
  acceptRescore,
}: PublishRequest): Promise<PublishOutcome> {
  if (!acceptRescore) {
    const counts = await countEvaluationDocs(eventId);
    const verdict = evaluateEditGuard({
      published,
      candidate,
      categoriesInUse: new Set(participants.map(({ category }) => category)),
      categoriesWithAssignments: new Set(
        participants
          .filter(({ assignedQuestions }) => (assignedQuestions?.length ?? 0) > 0)
          .map(({ category }) => category)
      ),
      evaluationDocumentCount: counts.total,
    });
    if (verdict.kind !== "allow") return verdict;
  }

  const config = await publishRevision(
    eventId,
    draft,
    published.contentHash,
    undefined,
    undefined,
    collectConfigIds(published)
  );
  return { kind: "published", config };
}

/**
 * The organizer's config editor for an EXISTING event.
 *
 * Publishing is guarded in three layers, and all three matter:
 *  - useConfigEditor refuses to publish a draft that does not validate;
 *  - evaluateEditGuard refuses structural changes that would strand
 *    participants, and demands acknowledgement for changes that invalidate
 *    recorded scores;
 *  - publishRevision compare-and-sets on the stored contentHash, so a second
 *    operator's concurrent edit cannot be silently overwritten.
 */
export function ConfigEditor() {
  const { t } = useTranslation();
  const {
    currentEvent,
    evaluationConfig,
    evaluationConfigStatus,
    evaluationConfigError,
  } = useEvent();
  const { data: participants } = useParticipantsList();

  const [step, setStep] = useState<Step>("scoring");

  const editor = useConfigEditor(
    evaluationConfig ? draftFromConfig(evaluationConfig) : undefined,
    evaluationConfig?.configVersion ?? "config-v1"
  );
  const { draft, dispatch, stamped, errors, isDeriving, isDirty, reset } = editor;

  // The published config the draft was started from. Publishing replaces that
  // one only (see publishRevision), so it must never quietly become a newer one.
  const [base, setBase] = useState(evaluationConfig);
  const startFrom = (config: EventEvaluationConfigV2) => {
    setBase(config);
    reset(draftFromConfig(config));
  };

  // Follow what is published, unless that would throw away edits.
  const [seenConfig, setSeenConfig] = useState(evaluationConfig);
  if (evaluationConfig !== seenConfig) {
    setSeenConfig(evaluationConfig);
    const isNew = evaluationConfig?.contentHash !== base?.contentHash;
    if (evaluationConfig && isNew && (!base || !isDirty)) startFrom(evaluationConfig);
  }

  const publish = useMutation({
    mutationFn: publishDraft,
    retry: false,
    onSuccess: (outcome) => {
      if (outcome.kind === "none") {
        notifySuccess({
          key: NOTIFY_KEYS.configPublish,
          title: t("configEditor.publish.noChanges"),
        });
      } else if (outcome.kind === "block") {
        notifyError({
          key: NOTIFY_KEYS.configPublish,
          title: t("configEditor.publish.blocked"),
          description: outcome.reason,
        });
      } else if (outcome.kind === "published") {
        startFrom(outcome.config);
        notifySuccess({
          key: NOTIFY_KEYS.configPublish,
          title: t("configEditor.publish.success"),
          description: t("configEditor.publish.successDetail", {
            version: outcome.config.configVersion,
          }),
        });
      }
    },
    onError: (error) => {
      notifyError({
        key: NOTIFY_KEYS.configPublish,
        title: t("configEditor.publish.failed"),
        description: describeError(error, t),
      });
    },
  });
  // Why the last attempt was not published, if the guard objected.
  const guard = publish.data;

  const freeze = useMutation({
    mutationFn: (eventId: string) => lockConfig(eventId),
    onSuccess: () => {
      notifySuccess({
        key: NOTIFY_KEYS.configPublish,
        title: t("configEditor.freeze.done"),
      });
    },
    onError: (error) => {
      notifyError({
        key: NOTIFY_KEYS.configPublish,
        title: t("configEditor.freeze.failed"),
        description: describeError(error, t),
      });
    },
  });

  if (!currentEvent) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="config-no-event">
        {t("configEditor.noEvent")}
      </p>
    );
  }

  // A frozen event is refused by publishRevision and firestore.rules, not by
  // the button: `configLocked` is on the event document, which the loaded
  // config does not include.

  const handlePublish = (acceptRescore: boolean) => {
    if (!stamped || !base || !participants) return;
    publish.mutate({
      eventId: currentEvent,
      draft,
      published: base,
      candidate: stamped,
      participants,
      acceptRescore,
    });
  };

  const isOutdated =
    isDirty &&
    !publish.isPending &&
    evaluationConfig !== null &&
    evaluationConfig.contentHash !== base?.contentHash;

  return (
    <div className="flex flex-col gap-4" data-testid="config-editor">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("configEditor.title")}</h2>
          <p className="text-xs text-muted-foreground" data-testid="config-status">
            {evaluationConfigStatus === "ready" && evaluationConfig
              ? t("configEditor.statusReady", {
                  version: evaluationConfig.configVersion,
                })
              : evaluationConfigStatus === "failClosed"
                ? t("configEditor.statusFailClosed", {
                    reason: evaluationConfigError ?? "",
                  })
                : t("configEditor.statusLoading")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {t("configEditor.size", {
              kb: (editor.approximateBytes / 1024).toFixed(1),
            })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!isDirty || publish.isPending}
            onClick={() =>
              evaluationConfig
                ? startFrom(evaluationConfig)
                : reset(emptyDraft(draft.configVersion))
            }
          >
            {t("configEditor.discard")}
          </Button>
          <Button
            size="sm"
            data-testid="config-save"
            // The guard needs to know which categories are in use.
            disabled={!editor.canPublish || !isDirty || !participants || publish.isPending}
            onClick={() => handlePublish(false)}
          >
            {publish.isPending
              ? t("configEditor.publishing")
              : t("configEditor.publish.action")}
          </Button>
        </div>
      </header>

      {isOutdated ? (
        <div
          role="alert"
          className="rounded-md border border-amber-500 bg-amber-50 p-3 text-sm dark:bg-amber-950"
          data-testid="config-outdated"
        >
          {t("configEditor.outdated")}
        </div>
      ) : null}

      {!editor.secureContext ? (
        <div className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm">
          {t("configEditor.insecureContext")}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {STEPS.map((candidate) => (
          <Button
            key={candidate}
            size="sm"
            variant={step === candidate ? "default" : "outline"}
            data-testid={`config-step-${candidate}`}
            onClick={() => setStep(candidate)}
          >
            {t(`configEditor.steps.${candidate}`)}
          </Button>
        ))}
      </div>

      {errors.length > 0 ? (
        <div
          className="rounded-md border border-destructive bg-destructive/10 p-3"
          data-testid="config-validation-errors"
        >
          <p className="mb-1 text-sm font-medium text-destructive">
            {t("configEditor.validationTitle", { count: errors.length })}
          </p>
          <ul className="list-inside list-disc text-xs text-destructive">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : isDeriving ? (
        <p className="text-xs text-muted-foreground" data-testid="config-deriving">
          {t("configEditor.checking")}
        </p>
      ) : (
        <p className="text-xs text-emerald-600" data-testid="config-valid">
          {t("configEditor.valid")}
        </p>
      )}

      {guard?.kind === "requireRescore" ? (
        <div
          className="rounded-md border border-amber-500 bg-amber-50 p-3 dark:bg-amber-950"
          data-testid="config-rescore-confirm"
        >
          <p className="text-sm font-medium">{t("configEditor.rescore.title")}</p>
          <p className="mb-2 text-xs">{guard.reason}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="destructive"
              data-testid="config-rescore-accept"
              onClick={() => handlePublish(true)}
            >
              {t("configEditor.rescore.accept")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => publish.reset()}>
              {t("configEditor.rescore.cancel")}
            </Button>
          </div>
        </div>
      ) : null}

      {guard?.kind === "block" ? (
        <div
          className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm"
          data-testid="config-blocked"
        >
          {guard.reason}
        </div>
      ) : null}

      <TextField
        label={t("configEditor.configVersion")}
        hint={t("configEditor.configVersionHint")}
        value={draft.configVersion}
        testId="config-version"
        onChange={(value) => dispatch({ type: "setConfigVersion", value })}
      />

      {step === "scoring" ? (
        <ScoringSection draft={draft} dispatch={dispatch} />
      ) : null}
      {step === "questionTypes" ? (
        <QuestionTypesSection draft={draft} dispatch={dispatch} />
      ) : null}
      {step === "categories" ? (
        <CategoriesSection draft={draft} dispatch={dispatch} />
      ) : null}
      {step === "rules" ? (
        <OverrideRulesSection draft={draft} dispatch={dispatch} />
      ) : null}
      {step === "adjustments" ? (
        <AdjustmentsSection draft={draft} dispatch={dispatch} />
      ) : null}

      <footer className="mt-2 border-t border-border pt-3">
        <h3 className="text-sm font-medium">{t("configEditor.freeze.title")}</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          {t("configEditor.freeze.description")}
        </p>
        <Button
          size="sm"
          variant="outline"
          data-testid="config-freeze"
          disabled={freeze.isPending}
          onClick={() => {
            if (window.confirm(t("configEditor.freeze.confirm"))) freeze.mutate(currentEvent);
          }}
        >
          {t("configEditor.freeze.action")}
        </Button>
      </footer>
    </div>
  );
}
