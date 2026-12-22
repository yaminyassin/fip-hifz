import React from "react";
import { useEvent } from "@/contexts/EventContext";
import { useTranslation } from "react-i18next";

/**
 * Renders its children only once the event's evaluation config is ready. A
 * missing or invalid config is an error on screen; there is no default one.
 */
export function EvaluationConfigGate({ children }: { children: React.ReactNode }) {
  const { currentEvent, evaluationConfigStatus, evaluationConfigError, isConnected } = useEvent();
  const { t } = useTranslation();

  if (!currentEvent) {
    return (
      <div
        data-testid="evaluation-config-gate-no-event"
        className="flex items-center justify-center p-8 text-muted-foreground"
      >
        {t("evaluationConfig.noEventSelected")}
      </div>
    );
  }

  if (evaluationConfigStatus === "idle" || evaluationConfigStatus === "loading") {
    return (
      <div
        data-testid="evaluation-config-gate-loading"
        className="flex flex-col items-center justify-center gap-4 p-8"
        role="status"
        aria-live="polite"
      >
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-muted border-t-primary" />
        {isConnected ? (
          <span className="sr-only">{t("common.loading")}</span>
        ) : (
          <p>{t("connection.lost")}</p>
        )}
      </div>
    );
  }

  if (evaluationConfigStatus === "failClosed") {
    return (
      <div
        data-testid="evaluation-config-gate-fail-closed"
        role="alert"
        className="m-4 rounded-lg border-2 border-red-500 bg-red-50 dark:bg-red-950/40 p-6 text-red-800 dark:text-red-200"
      >
        <h2 className="text-lg font-bold mb-2">
          {t("evaluationConfig.failClosedTitle")}
        </h2>
        <p className="text-sm">
          {t("evaluationConfig.failClosedBody", { eventId: currentEvent })}
        </p>
        {evaluationConfigError && (
          <pre className="mt-3 whitespace-pre-wrap rounded bg-red-100 dark:bg-red-900/40 p-2 text-xs">
            {evaluationConfigError}
          </pre>
        )}
      </div>
    );
  }

  return <>{children}</>;
}
