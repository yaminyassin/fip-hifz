import { useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shadcn/table";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useParticipantsList } from "@/hooks/useParticipantsList";
import type { Participant } from "@/models/models";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import type { CategorySelection } from "@/lib/categoryFilter";
import { groupBySchedule, scheduleOf } from "@/lib/schedule";
import { useEvent } from "@/contexts/EventContext";
import { describeError } from "@/lib/describeError";
import { NOTIFY_KEYS, notifyError } from "@/lib/notify";
import { ActivationConflictError, activateParticipant } from "@/services/participants";

type DisplayStatus = "active" | "pending" | "completed";

const STATUS_CLASSES: Record<DisplayStatus, string> = {
  active: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  pending: "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200",
  completed: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
};

function displayStatusOf(participant: Participant): DisplayStatus {
  if (participant.isDone) return "completed";
  return participant.isActive ? "active" : "pending";
}

export function ParticipantStatusTable() {
  const { t } = useTranslation();
  const { currentEvent, evaluationConfig } = useEvent();
  const { data: participants = [], isLoading } = useParticipantsList();

  const [selectedCategories, setSelectedCategories] = useState<CategorySelection>("all");
  const [selectedSchedule, setSelectedSchedule] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState<DisplayStatus | "all">("all");
  const [searchTerm, setSearchTerm] = useState("");

  const categories = evaluationConfig ? Object.keys(evaluationConfig.categories).sort() : [];
  const schedules = groupBySchedule(participants).map(([schedule]) => schedule);
  const statusOptions = [
    { value: "all", label: t("admin.filter.all_statuses") },
    { value: "active", label: t("common.active") },
    { value: "pending", label: t("status.pending") },
    { value: "completed", label: t("common.completed") },
  ];
  const statusText: Record<DisplayStatus, string> = {
    active: t("common.active"),
    pending: t("common.inactive"),
    completed: t("common.completed"),
  };

  const setActiveMutation = useMutation({
    mutationFn: async (participantId: string) => {
      if (!currentEvent) throw new Error("No event selected");
      const seenActive = participants.filter(({ isActive }) => isActive).map(({ id }) => id);
      await activateParticipant(currentEvent, participantId, seenActive);
    },
    onError: (error, participantId) => {
      console.error("Error setting participant active:", error);
      const name = participants.find(({ id }) => id === participantId)?.name ?? participantId;
      notifyError({
        key: NOTIFY_KEYS.participantSave,
        title: t("admin.participants.updateFailedTitle"),
        description:
          error instanceof ActivationConflictError
            ? t("admin.participants.activatedElsewhere", { name })
            : t("admin.participants.updateFailedDesc", { name, reason: describeError(error, t) }),
      });
    },
  });

  const searchedName = searchTerm.trim().toLowerCase();
  const groupedParticipants = groupBySchedule(
    participants.filter(
      (participant) =>
        (participant.name || "").toLowerCase().includes(searchedName) &&
        (selectedCategories === "all" || selectedCategories.includes(participant.category)) &&
        (selectedSchedule === "all" || scheduleOf(participant) === selectedSchedule) &&
        (selectedStatus === "all" || displayStatusOf(participant) === selectedStatus)
    )
  );

  const handleActivate = ({ id, name, isDone }: Participant) => {
    if (isDone && !window.confirm(t("admin.participants.confirmReopen", { name }))) return;
    setActiveMutation.mutate(id);
  };

  const renderParticipantRow = (participant: Participant) => {
    const displayStatus = displayStatusOf(participant);
    const isMutatingThisParticipant =
      setActiveMutation.isPending &&
      setActiveMutation.variables === participant.id;

    return (
      <TableRow
        key={participant.id}
        aria-current={participant.isActive ? "page" : undefined}
      >
        <TableCell className="font-medium">
          {participant.name || t("common.unnamed")}
        </TableCell>
        <TableCell>{participant.category || "-"}</TableCell>
        <TableCell>{participant.scheduled || "-"}</TableCell>
        <TableCell>
          <span
            className={cn(
              "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium",
              STATUS_CLASSES[displayStatus]
            )}
          >
            {statusText[displayStatus]}
          </span>
        </TableCell>
        <TableCell className="text-right">
          <Button
            variant={participant.isActive ? "outline" : "default"}
            size="sm"
            disabled={
              participant.isActive ||
              setActiveMutation.isPending
            }
            onClick={() => handleActivate(participant)}
            aria-label={
              participant.isActive
                ? t("admin.participants.currentlyActive")
                : participant.isDone
                  ? t("admin.participants.reopenAria", { name: participant.name })
                  : t("admin.participants.setActiveAria")
            }
            aria-disabled={
              participant.isActive ||
              setActiveMutation.isPending
            }
          >
            {isMutatingThisParticipant ? (
              <Loader2
                className="h-4 w-4 animate-spin mr-2"
                aria-hidden="true"
              />
            ) : null}
            {participant.isActive
              ? t("admin.participants.currentlyActive")
              : participant.isDone
                ? t("admin.participants.reopen")
                : t("admin.participants.setActive")}
          </Button>
        </TableCell>
      </TableRow>
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2
          className="h-8 w-8 animate-spin text-primary"
          aria-label={t("common.loading")}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row items-start lg:items-center gap-4">
        <div className="flex items-center space-x-2">
          <span className="text-sm font-medium">{t("admin.filter.category")}:</span>
          <CategoryFilter
            categories={categories}
            selection={selectedCategories}
            onChange={setSelectedCategories}
          />
        </div>

        <div className="flex items-center space-x-2">
          <label htmlFor="schedule-filter" className="text-sm font-medium">
            {t("participants.filter.by_schedule")}:
          </label>
          <Select value={selectedSchedule} onValueChange={setSelectedSchedule}>
            <SelectTrigger id="schedule-filter" className="w-[180px]">
              <SelectValue placeholder={t("participants.filter.all_schedules")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("participants.filter.all_schedules")}
              </SelectItem>
              {schedules.map((schedule) => (
                <SelectItem key={schedule} value={schedule}>
                  {schedule}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center space-x-2">
          <label htmlFor="status-filter" className="text-sm font-medium">
            {t("participants.filter.by_status")}:
          </label>
          <Select
            value={selectedStatus}
            onValueChange={(status) => setSelectedStatus(status as DisplayStatus | "all")}
          >
            <SelectTrigger id="status-filter" className="w-[150px]">
              <SelectValue placeholder={t("participants.filter.all_statuses")} />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((status) => (
                <SelectItem key={status.value} value={status.value}>
                  {status.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center space-x-2">
          <label htmlFor="search-input" className="text-sm font-medium">
            {t("admin.filter.search")}:
          </label>
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="search-input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t("admin.filter.searchPlaceholder")}
              className="w-[200px] pl-8"
            />
          </div>
        </div>
      </div>

      <div className="space-y-6 relative">
        {groupedParticipants.length === 0 ? (
          <div className="border rounded-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("admin.participants.name")}</TableHead>
                  <TableHead>{t("admin.participants.category")}</TableHead>
                  <TableHead>{t("admin.participants.scheduled")}</TableHead>
                  <TableHead>{t("admin.participants.status")}</TableHead>
                  <TableHead className="text-right">
                    {t("admin.participants.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="h-24 text-center text-muted-foreground"
                  >
                    {t("admin.participants.noParticipants")}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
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
                      <TableHead>{t("admin.participants.name")}</TableHead>
                      <TableHead>{t("admin.participants.category")}</TableHead>
                      <TableHead>{t("admin.participants.scheduled")}</TableHead>
                      <TableHead>{t("admin.participants.status")}</TableHead>
                      <TableHead className="text-right">
                        {t("admin.participants.actions")}
                      </TableHead>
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
  );
}
