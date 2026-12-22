import { useTranslation } from "react-i18next";
import { useEvent } from "@/contexts/EventContext";
import { useListenerError } from "@/hooks/useLiveQuery";
import { cn } from "@/lib/utils";

const TONES = {
  error: {
    operator: "border-red-500 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200",
    audience: "border-red-300 bg-red-600 text-white",
  },
  warning: {
    operator: "border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100",
    audience: "border-amber-200 bg-amber-500 text-black",
  },
};

/**
 * Says that what is on screen may be out of date: the connection is lost
 * (Firestore reconnects by itself) or a listener died (only a reload helps).
 *
 * The audience variant is a corner badge outside the page flow. The projector
 * pages fill the screen exactly and nobody can scroll them, so a banner in the
 * flow would push the bottom of the Quran page off it. It leaves out
 * Firestore's message, which only an operator needs.
 */
export const LiveUpdatesBanner = ({
  variant = "operator",
}: {
  variant?: "operator" | "audience";
}) => {
  const { t } = useTranslation();
  const listenerError = useListenerError();
  const { isConnected } = useEvent();

  if (listenerError === null && isConnected) return null;

  const isDead = listenerError !== null;
  const tone = TONES[isDead ? "error" : "warning"][variant];
  const testId = isDead ? "live-updates-banner" : "connection-lost-banner";

  if (variant === "audience") {
    return (
      <div
        role="alert"
        data-testid={testId}
        className={cn(
          "fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full border-2 px-6 py-3 text-xl font-bold shadow-lg",
          tone
        )}
      >
        <span
          aria-hidden="true"
          className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-current"
        />
        {isDead ? t("participants.listenerErrorAudience") : t("connection.lostAudience")}
      </div>
    );
  }

  return (
    <div
      role="alert"
      data-testid={testId}
      className={cn("w-full rounded-lg border-2 px-4 py-3 text-sm", tone)}
    >
      {isDead ? t("participants.listenerError") : t("connection.lost")}
      {isDead && <span className="ml-2 text-xs opacity-80">({listenerError})</span>}
    </div>
  );
};
