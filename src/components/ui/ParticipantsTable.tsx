import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shadcn/table";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { Eye } from "lucide-react";
import { useEffect, useState } from "react";
import { LazyBoundary } from "@/components/ui/LazyBoundary";
import { Modal } from "@/components/ui/Modal";
import { createLazyChunk, scheduleIdlePreload } from "@/lib/lazyChunk";
import { countExpectedJuries } from "@/lib/participantScores";
import type { ParticipantWithScores } from "@/hooks/useParticipants";
import { groupBySchedule } from "@/lib/schedule";

const scoreDetailsChunk = createLazyChunk(() =>
  import("@/components/ui/ScoreDetailsDialog").then((m) => ({
    default: m.ScoreDetailsDialog,
  }))
);

interface ParticipantsTableProps {
  participants: ParticipantWithScores[];
  activeJuryIds?: readonly string[];
}

export const ParticipantsTable = ({
  participants,
  activeJuryIds = [],
}: ParticipantsTableProps) => {
  const { t } = useTranslation();
  const [detailsId, setDetailsId] = useState<string | null>(null);
  // Looked up on every render, so open details follow the live scores.
  const detailsParticipant = participants.find(({ id }) => id === detailsId);

  useEffect(() => scheduleIdlePreload([scoreDetailsChunk]), []);

  const groupedParticipants = groupBySchedule(participants);

  const renderParticipantRow = (participant: ParticipantWithScores) => {
    const juryCount = participant.juryIds.length;
    const expectedJuryCount = countExpectedJuries(participant, activeJuryIds);
    // A jury that did not score every question does not count towards the
    // average. Showing how many did makes that visible.
    const juryCountIsShort = expectedJuryCount > 0 && juryCount < expectedJuryCount;

    return (
      <TableRow key={participant.id}>
        <TableCell>{participant.name}</TableCell>
        <TableCell>{participant.age}</TableCell>
        <TableCell>{participant.country}</TableCell>
        <TableCell>
          {participant.category}
          {participant.scoringError && (
            <span
              className="ml-2 text-xs font-semibold text-red-600"
              title={participant.scoringError}
            >
              ⚠ {t("participants.table.categoryError")}
            </span>
          )}
        </TableCell>
        <TableCell>{participant.school}</TableCell>
        <TableCell>{participant.scheduled}</TableCell>
        <TableCell>
          {participant.isDone
            ? t("participants.table.statusComplete")
            : t("participants.table.statusPending")}
        </TableCell>
        <TableCell className="font-bold">
          {participant.finalScore >= 0
            ? `${participant.finalScore.toFixed(2)} pts`
            : "-"}
        </TableCell>
        <TableCell>
          {expectedJuryCount > 0 ? (
            <span
              className={juryCountIsShort ? "font-semibold text-amber-600" : ""}
              title={
                juryCountIsShort
                  ? t("participants.table.juryCountShortTooltip")
                  : undefined
              }
            >
              {t("participants.table.juryCountOfExpected", {
                counted: juryCount,
                expected: expectedJuryCount,
              })}
              {juryCountIsShort && " \u26A0"}
            </span>
          ) : juryCount > 0 ? (
            juryCount
          ) : (
            "-"
          )}
        </TableCell>
        <TableCell>
          <Button
            variant="outline"
            size="sm"
            className="flex items-center gap-1"
            onMouseEnter={() => scoreDetailsChunk.preload()}
            onFocus={() => scoreDetailsChunk.preload()}
            onClick={() => setDetailsId(participant.id)}
            disabled={!participant.isDone || participant.finalScore < 0}
            aria-label={t("participants.actions.viewDetails")}
          >
            <Eye className="h-4 w-4" />
            {t("participants.actions.details")}
          </Button>
        </TableCell>
      </TableRow>
    );
  };

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-6 relative">
          {groupedParticipants.length === 0 ? (
            <div className="border rounded-md">
              <div className="overflow-x-auto w-full">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("participants.table.name")}</TableHead>
                      <TableHead>{t("participants.table.age")}</TableHead>
                      <TableHead>{t("participants.table.country")}</TableHead>
                      <TableHead>{t("participants.table.category")}</TableHead>
                      <TableHead>{t("participants.table.school")}</TableHead>
                      <TableHead>{t("participants.table.scheduled")}</TableHead>
                      <TableHead>{t("participants.table.status")}</TableHead>
                      <TableHead className="font-bold">
                        {t("participants.table.totalScore")}
                      </TableHead>
                      <TableHead>{t("participants.table.juryCount")}</TableHead>
                      <TableHead>{t("participants.table.actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="h-24 text-center text-muted-foreground"
                      >
                        {t("admin.participants.noParticipants")}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : (
            groupedParticipants.map(([scheduledValue, groupParticipants]) => (
              <div key={scheduledValue} className="space-y-2">
                <div className="flex items-center space-x-2">
                  <h3 className="text-sm font-medium text-muted-foreground">
                    {t("admin.participants.scheduledGroup", {
                      scheduled: scheduledValue,
                    })}
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    ({groupParticipants.length}{" "}
                    {groupParticipants.length === 1
                      ? t("admin.participants.participant")
                      : t("admin.participants.participants")}
                    )
                  </span>
                </div>

                <div className="border rounded-md overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("participants.table.name")}</TableHead>
                        <TableHead>{t("participants.table.age")}</TableHead>
                        <TableHead>{t("participants.table.country")}</TableHead>
                        <TableHead>
                          {t("participants.table.category")}
                        </TableHead>
                        <TableHead>{t("participants.table.school")}</TableHead>
                        <TableHead>
                          {t("participants.table.scheduled")}
                        </TableHead>
                        <TableHead>{t("participants.table.status")}</TableHead>
                        <TableHead className="font-bold">
                          {t("participants.table.totalScore")}
                        </TableHead>
                        <TableHead>
                          {t("participants.table.juryCount")}
                        </TableHead>
                        <TableHead>{t("participants.table.actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groupParticipants.map(renderParticipantRow)}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {detailsParticipant && (
        <LazyBoundary
          resetKey={detailsParticipant.id}
          onRetry={() => scoreDetailsChunk.reset()}
          loadingFallback={null}
          errorFallback={(retry) => (
            <Modal
              title={t("participants.actions.details")}
              onClose={() => setDetailsId(null)}
              className="max-w-md"
            >
              <div role="alert" className="space-y-4">
                <p className="text-sm text-destructive">{t("common.chunkLoadError")}</p>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDetailsId(null)}
                  >
                    {t("common.close")}
                  </Button>
                  <Button type="button" size="sm" onClick={retry}>
                    {t("common.retry")}
                  </Button>
                </div>
              </div>
            </Modal>
          )}
          render={() => {
            const Dialog = scoreDetailsChunk.Component;
            return (
              <Dialog
                participant={detailsParticipant}
                onClose={() => setDetailsId(null)}
              />
            );
          }}
        />
      )}
    </>
  );
};
