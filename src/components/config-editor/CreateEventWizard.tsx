import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { createEvent, type CreateEventParams } from "@/services/eventProvisioning";
import { slugifyEventId } from "@/lib/slugifyEventId";
import { describeError } from "@/lib/describeError";
import { NOTIFY_KEYS, notifyError, notifySuccess } from "@/lib/notify";
import { useConfigEditor } from "./useConfigEditor";
import { registerConfigEditorTranslations } from "@/locales/loadConfigEditorTranslations";
import { CategoriesSection, QuestionTypesSection, ScoringSection } from "./sections";
import { AdjustmentsSection, OverrideRulesSection } from "./rulesSections";
import { TextField } from "./fields";

registerConfigEditorTranslations();

type Step = "identity" | "scoring" | "questionTypes" | "categories" | "rules" | "adjustments";

const STEPS: Step[] = [
  "identity",
  "scoring",
  "questionTypes",
  "categories",
  "rules",
  "adjustments",
];

/**
 * Creates an event and its config in one commit. An event without a config
 * cannot be used, so there is no "configure later".
 */
export function CreateEventWizard({
  onCreated,
  onCancel,
}: {
  onCreated: (eventId: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>("identity");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [password, setPassword] = useState("");

  const eventId = slugifyEventId(name);
  const editor = useConfigEditor(undefined, `${eventId || "event"}-v1`);
  const { draft, dispatch, errors, isDeriving } = editor;

  const identityComplete =
    eventId.length > 0 && name.trim().length > 0 && password.length > 0;

  const create = useMutation({
    mutationFn: (event: CreateEventParams) => createEvent(event),
    // Creating is not idempotent: a retry after a lost response would report
    // "already exists" for the event it just created.
    retry: false,
    onSuccess: (_config, event) => {
      notifySuccess({
        key: NOTIFY_KEYS.configPublish,
        title: t("configEditor.create.success", { name: event.name }),
      });
      onCreated(event.eventId);
    },
    onError: (error) => {
      notifyError({
        key: NOTIFY_KEYS.configPublish,
        title: t("configEditor.create.failed"),
        description: describeError(error, t),
      });
    },
  });

  const handleCreate = () =>
    create.mutate({
      eventId,
      name: name.trim(),
      description: description.trim(),
      eventPassword: password,
      draft: { ...draft, configVersion: `${eventId}-v1` },
    });

  return (
    <div className="flex flex-col gap-4" data-testid="create-event-wizard">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("configEditor.create.title")}</h2>
          <p className="text-xs text-muted-foreground">
            {t("configEditor.create.description")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>
            {t("configEditor.create.cancel")}
          </Button>
          <Button
            size="sm"
            data-testid="create-event-submit"
            disabled={!identityComplete || !editor.canPublish || create.isPending}
            onClick={handleCreate}
          >
            {create.isPending
              ? t("configEditor.create.creating")
              : t("configEditor.create.action")}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        {STEPS.map((candidate) => (
          <Button
            key={candidate}
            size="sm"
            variant={step === candidate ? "default" : "outline"}
            data-testid={`create-step-${candidate}`}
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
        <p className="text-xs text-muted-foreground">{t("configEditor.checking")}</p>
      ) : (
        <p className="text-xs text-emerald-600" data-testid="config-valid">
          {t("configEditor.valid")}
        </p>
      )}

      {step === "identity" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t("configEditor.create.name")}
            value={name}
            testId="create-event-name"
            onChange={setName}
            hint={
              eventId
                ? t("configEditor.create.idPreview", { id: eventId })
                : t("configEditor.create.nameHint")
            }
          />
          <TextField
            label={t("configEditor.create.password")}
            value={password}
            testId="create-event-password"
            onChange={setPassword}
            hint={t("configEditor.create.passwordHint")}
          />
          <TextField
            label={t("configEditor.create.descriptionField")}
            value={description}
            testId="create-event-description"
            onChange={setDescription}
          />
        </div>
      ) : null}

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
    </div>
  );
}
