import { isToastOpen, toast } from "@/components/shadcn/use-toast";

/**
 * The app's notifications.
 *
 * - Only one toast is visible at a time (TOAST_LIMIT), so a notification with the
 *   same key updates it. What can fail several times in a loop should be one
 *   message.
 * - Errors stay until dismissed: an operator who looked away has to know that a
 *   score was not saved.
 * - The audience pages show none. They are projected in front of the whole hall
 *   and report problems in their own layout, see LiveUpdatesBanner.
 */

const AUDIENCE_ROUTES = ["/big-screen", "/quran-page", "/randomizer-audience"];

function isAudienceRoute(): boolean {
  if (typeof window === "undefined") return false;
  return AUDIENCE_ROUTES.some((route) =>
    window.location.pathname.startsWith(route)
  );
}

type ToastHandle = ReturnType<typeof toast>;

const active = new Map<string, ToastHandle>();

export interface NotifyOptions {
  /** Stable identity for this notification. Repeat calls update in place. */
  key: string;
  title: string;
  description?: string;
}

function show(
  options: NotifyOptions,
  variant: "default" | "destructive" | "warning" | "success",
  persistent: boolean
): void {
  if (isAudienceRoute()) return;

  const existing = active.get(options.key);
  const payload = {
    title: options.title,
    description: options.description,
    variant,
    // Radix reads `duration`; Infinity means "until dismissed".
    duration: persistent ? Infinity : undefined,
  };

  // A toast the operator closed (or that timed out) cannot be updated back into
  // view; the same failure happening again needs a new one.
  if (existing && isToastOpen(existing.id)) {
    existing.update({ id: existing.id, ...payload });
    return;
  }

  const handle = toast(payload);
  active.set(options.key, handle);
}

/**
 * For a failure after which going on would produce wrong data. Stays until
 * dismissed.
 */
export function notifyError(options: NotifyOptions): void {
  show(options, "destructive", true);
}

/** Something is off, but the operation stands. */
export function notifyWarning(options: NotifyOptions): void {
  show(options, "warning", false);
}

export function notifySuccess(options: NotifyOptions): void {
  show(options, "success", false);
}

export function dismissNotification(key: string): void {
  const existing = active.get(key);
  if (!existing) return;
  existing.dismiss();
  active.delete(key);
}

/** So that a second failure of the same kind updates its toast. */
export const NOTIFY_KEYS = {
  juryScoreSave: "jury.score.save",
  juryScoreLoad: "jury.score.load",
  juryFinish: "jury.finish",
  juryRules: "jury.rules",
  randomizerGenerate: "randomizer.generate",
  participantSave: "participant.save",
  participantDelete: "participant.delete",
  juryManage: "jury.manage",
  configPublish: "config.publish",
  configLoad: "config.load",
  exportParticipants: "export.participants",
  listenerDisconnected: "listener.disconnected",
} as const;
