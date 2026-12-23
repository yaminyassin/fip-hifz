import { isToastOpen, toast } from "@/components/shadcn/use-toast";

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

export function notifyError(options: NotifyOptions): void {
  show(options, "destructive", true);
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
  accessCodes: "access.codes",
} as const;
