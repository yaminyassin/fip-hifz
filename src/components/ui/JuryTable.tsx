import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shadcn/table";
import { useEvent } from "@/contexts/EventContext";
import { useJuryMembers } from "@/hooks/useJuryMembers";
import { describeError } from "@/lib/describeError";
import { notifyError, notifySuccess, NOTIFY_KEYS } from "@/lib/notify";
import type { Jury } from "@/models/models";
import {
  setAllJuryActive,
  updateJuryActiveStatus,
  updateJuryEvaluationStatus,
} from "@/services/jury";

function JuryRow({ jury, eventId }: { jury: Jury; eventId: string }) {
  const { t } = useTranslation();

  const notifyFailure = (title: string, error: Error) => {
    console.error("Error updating jury member:", error);
    notifyError({
      key: NOTIFY_KEYS.juryManage,
      title,
      description: t("admin.jury.actionFailedDesc", { name: jury.name, reason: describeError(error, t) }),
    });
  };

  const setActive = useMutation({
    mutationFn: (isActive: boolean) => updateJuryActiveStatus(eventId, jury.id, isActive),
    onSuccess: (_result, isActive) => {
      notifySuccess({
        key: NOTIFY_KEYS.juryManage,
        title: t("admin.jury.activeStatusUpdatedTitle"),
        description: isActive
          ? t("admin.jury.activatedDesc", { name: jury.name })
          : t("admin.jury.deactivatedDesc", { name: jury.name }),
      });
    },
    onError: (error) => notifyFailure(t("admin.jury.activeStatusFailedTitle"), error),
  });

  const setFinished = useMutation({
    mutationFn: (hasFinished: boolean) =>
      updateJuryEvaluationStatus(eventId, jury.id, hasFinished),
    onSuccess: () => {
      notifySuccess({
        key: NOTIFY_KEYS.juryManage,
        title: t("admin.jury.evaluationStatusUpdatedTitle"),
        description: t("admin.jury.evaluationStatusUpdatedDesc", { name: jury.name }),
      });
    },
    onError: (error) => notifyFailure(t("admin.jury.evaluationStatusFailedTitle"), error),
  });

  return (
    <TableRow>
      <TableCell className="font-medium">{jury.name}</TableCell>
      <TableCell>
        {t("jury.question")} {jury.currentQuestion}
      </TableCell>
      <TableCell>
        <button
          type="button"
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors hover:opacity-80 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 ${
            jury.hasFinishedEvaluating
              ? "bg-green-100 text-green-800 hover:bg-green-200"
              : "bg-yellow-100 text-yellow-800 hover:bg-yellow-200"
          }`}
          disabled={setFinished.isPending}
          onClick={() => setFinished.mutate(!jury.hasFinishedEvaluating)}
          aria-label={`Toggle evaluation status for ${jury.name}. Current status: ${
            jury.hasFinishedEvaluating ? "completed" : "in progress"
          }`}
        >
          {setFinished.isPending
            ? t("common.updating")
            : jury.hasFinishedEvaluating
              ? t("jury.actions.completed")
              : t("jury.messages.inProgress")}
        </button>
      </TableCell>
      <TableCell>
        <Button
          onClick={() => setActive.mutate(!jury.isActive)}
          disabled={setActive.isPending}
          variant={jury.isActive ? "destructive" : "default"}
          size="sm"
          className={
            jury.isActive ? "bg-red-500 hover:bg-red-600" : "bg-green-500 hover:bg-green-600"
          }
        >
          {setActive.isPending
            ? t("common.updating")
            : jury.isActive
              ? t("admin.actions.deactivate")
              : t("admin.actions.activate")}
        </Button>
      </TableCell>
    </TableRow>
  );
}

export const JuryTable = () => {
  const { t } = useTranslation();
  const { currentEvent } = useEvent();
  const { data: juryMembers = [], isLoading } = useJuryMembers();

  const activateAll = useMutation({
    mutationFn: (eventId: string) => setAllJuryActive(eventId, true),
    onSuccess: () => {
      notifySuccess({
        key: NOTIFY_KEYS.juryManage,
        title: t("admin.jury.allActivatedTitle"),
        description: t("admin.jury.allActivatedDesc"),
      });
    },
    onError: (error) => {
      console.error("Error setting all jury active:", error);
      notifyError({
        key: NOTIFY_KEYS.juryManage,
        title: t("admin.jury.allActivatedFailedTitle"),
        description: t("admin.jury.bulkFailedDesc", { reason: describeError(error, t) }),
      });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <p className="text-muted-foreground">{t("common.loading")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 className="text-lg font-semibold">{t("admin.table.juryMembers")}</h3>
        <Button
          onClick={() => currentEvent && activateAll.mutate(currentEvent)}
          disabled={activateAll.isPending}
          className="bg-green-600 hover:bg-green-700"
        >
          {activateAll.isPending ? t("common.loading") : t("admin.actions.setAllActive")}
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("admin.table.juryName")}</TableHead>
              <TableHead>{t("admin.table.currentQuestion")}</TableHead>
              <TableHead>{t("admin.table.evaluationStatus")}</TableHead>
              <TableHead>{t("admin.table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {currentEvent &&
              juryMembers.map((jury) => (
                <JuryRow key={jury.id} jury={jury} eventId={currentEvent} />
              ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
