import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Download, Filter, ListFilter, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import { EvaluationConfigGate } from "@/components/EvaluationConfigGate";
import { CategoryFilter } from "@/components/ui/CategoryFilter";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import { Modal } from "@/components/ui/Modal";
import { ParticipantScoreVisualizations } from "@/components/ui/ParticipantScoreVisualizations";
import { ParticipantsTable } from "@/components/ui/ParticipantsTable";
import { useEvent } from "@/contexts/EventContext";
import type { ParticipantWithScores } from "@/evaluation/participantScoring";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";
import { useJuryMembers } from "@/hooks/useJuryMembers";
import { useParticipants } from "@/hooks/useParticipants";
import type { CategorySelection } from "@/lib/categoryFilter";
import { describeError } from "@/lib/describeError";
import { listenAhead } from "@/lib/live";
import { notifyError, notifySuccess, NOTIFY_KEYS } from "@/lib/notify";
import {
  averageAdjustmentTotal,
  compareByScoreDescending,
  isRanked,
} from "@/lib/participantScores";
import { downloadParticipantsExport } from "@/lib/participantsExport";
import { groupBySchedule, scheduleOf } from "@/lib/schedule";
import { liveSources } from "@/services/liveSources";

const CheckboxItem = ({
  checked,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) => (
  <div className="flex items-center space-x-2">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      className="h-4 w-4 rounded border-gray-300"
    />
    <span className="text-sm">{children}</span>
  </div>
);

export const Route = createFileRoute("/participants")({
  loaderDeps: ({ search }) => ({ event: search.event }),
  loader: listenAhead((eventId) => [
    liveSources.participants(eventId),
    liveSources.evaluationScores(eventId),
    liveSources.juryEvaluationInputs(eventId),
    liveSources.juryMembers(eventId),
  ]),
  component: RouteComponent,
});

type SortOption =
  | "finalScore_desc"
  | "finalScore_asc"
  | "name_asc"
  | "name_desc"
  | "bonus_desc"
  | "bonus_asc";

interface ExportRequest {
  config: EventEvaluationConfigV2;
  onlyJuries: readonly string[];
}

function sortParticipants(
  participants: readonly ParticipantWithScores[],
  option: SortOption
): ParticipantWithScores[] {
  const [key, order] = option.split("_");
  const direction = order === "asc" ? 1 : -1;
  return [...participants].sort((a, b) => {
    if (key === "name") return a.name.localeCompare(b.name) * direction;
    if (key === "bonus") {
      return (averageAdjustmentTotal(a) - averageAdjustmentTotal(b)) * direction;
    }
    if (isRanked(a) !== isRanked(b)) return isRanked(a) ? -1 : 1;
    return -compareByScoreDescending(a, b) * direction;
  });
}

function RouteComponent() {
  return (
    <EvaluationConfigGate>
      <ParticipantsRoute />
    </EvaluationConfigGate>
  );
}

function ParticipantsRoute() {
  const { t } = useTranslation();
  const { evaluationConfig } = useEvent();
  const { data: participants = [], isLoading } = useParticipants();
  const { data: juryMembers = [] } = useJuryMembers();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<CategorySelection>("all");
  const [sortOption, setSortOption] = useState<SortOption>("finalScore_desc");
  const [selectedSchedule, setSelectedSchedule] = useState("all");
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [selectedJuriesForExport, setSelectedJuriesForExport] = useState<string[]>([]);
  const [exportWithJuryFilter, setExportWithJuryFilter] = useState(false);

  const categories = evaluationConfig ? Object.keys(evaluationConfig.categories).sort() : [];
  const schedules = groupBySchedule(participants).map(([schedule]) => schedule);
  const availableJuries = [...new Set(participants.flatMap(({ juryIds }) => juryIds))].sort();
  const juryNames = new Map(
    juryMembers.map((jury) => [jury.id, jury.name || `Jury ${jury.id}`] as const)
  );

  const activeJuryIds = juryMembers.filter((jury) => jury.isActive).map(({ id }) => id);

  const searchedName = searchQuery.toLowerCase();
  const searchFilteredParticipants = participants.filter((participant) =>
    participant.name.toLowerCase().includes(searchedName)
  );
  const processedParticipants = sortParticipants(
    searchFilteredParticipants.filter(
      (participant) =>
        (selectedCategories === "all" || selectedCategories.includes(participant.category)) &&
        (selectedSchedule === "all" || scheduleOf(participant) === selectedSchedule)
    ),
    sortOption
  );

  const exportMutation = useMutation({
    mutationFn: async ({ config, onlyJuries }: ExportRequest) => {
      const fileName = [
        "Participants-Export",
        selectedCategories === "all" ? "All-Categories" : selectedCategories.join("-"),
        ...(onlyJuries.length > 0 ? [`Jury-Filtered-${onlyJuries.length}`] : []),
        new Date().toISOString().split("T")[0],
      ].join("-");
      await downloadParticipantsExport(`${fileName}.xlsx`, {
        config,
        participants: processedParticipants,
        onlyJuries,
        juryNames,
        activeJuryIds,
      });
      return `${fileName}.xlsx`;
    },
    retry: false,
    onSuccess: (file) => {
      notifySuccess({
        key: NOTIFY_KEYS.exportParticipants,
        title: t("participants.export.doneTitle"),
        description: t("participants.export.doneDesc", { file }),
      });
    },
    onError: (error) => {
      console.error("Error exporting to Excel:", error);
      notifyError({
        key: NOTIFY_KEYS.exportParticipants,
        title: t("participants.export.failedTitle"),
        description: t("participants.export.failedDesc", { reason: describeError(error, t) }),
      });
    },
  });

  const closeExportDialog = () => {
    setIsExportDialogOpen(false);
    setExportWithJuryFilter(false);
    setSelectedJuriesForExport([]);
  };

  if (isLoading) {
    return (
      <div className="container mx-auto space-y-6 p-6">
        <LiveUpdatesBanner />
        {t("common.loading")}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto p-6 space-y-6">
        <LiveUpdatesBanner />

        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold tracking-tight">{t("participants.header.title")}</h1>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <CategoryFilter
              categories={categories}
              selection={selectedCategories}
              onChange={setSelectedCategories}
            />

            <Select
              value={sortOption}
              onValueChange={(option) => setSortOption(option as SortOption)}
            >
              <SelectTrigger className="w-full sm:w-[240px]">
                <div className="flex items-center gap-2">
                  <ListFilter className="h-4 w-4" />
                  <SelectValue placeholder={t("participants.filter.sort_by")} />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="finalScore_desc">{t("participants.filter.score_desc")}</SelectItem>
                <SelectItem value="finalScore_asc">{t("participants.filter.score_asc")}</SelectItem>
                <SelectItem value="name_asc">{t("participants.filter.name_asc")}</SelectItem>
                <SelectItem value="name_desc">{t("participants.filter.name_desc")}</SelectItem>
                <SelectItem value="bonus_desc">{t("participants.filter.bonus_desc")}</SelectItem>
                <SelectItem value="bonus_asc">{t("participants.filter.bonus_asc")}</SelectItem>
              </SelectContent>
            </Select>

            <Select value={selectedSchedule} onValueChange={setSelectedSchedule}>
              <SelectTrigger className="w-full sm:w-[200px]">
                <div className="flex items-center gap-2">
                  <Filter className="h-4 w-4" />
                  <SelectValue placeholder={t("participants.filter.by_schedule")} />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("participants.filter.all_schedules")}</SelectItem>
                {schedules.map((schedule) => (
                  <SelectItem key={schedule} value={schedule}>
                    {schedule}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              onClick={() => setIsExportDialogOpen(true)}
              disabled={processedParticipants.length === 0}
              variant="outline"
              className="flex items-center gap-2"
            >
              <Download className="h-4 w-4" />
              {t("participants.export.excel")}
            </Button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t("participants.searchPlaceholder")}
              className="pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="rounded-lg border bg-card">
          <ParticipantsTable
            participants={processedParticipants}
            activeJuryIds={activeJuryIds}
          />
        </div>

        <ParticipantScoreVisualizations participants={searchFilteredParticipants} />
      </div>

      {isExportDialogOpen && (
        <Modal
          title={t("participants.export.options")}
          onClose={closeExportDialog}
          className="max-w-2xl"
        >
          <div className="space-y-4">
            <div className="flex items-center space-x-2">
              <CheckboxItem checked={exportWithJuryFilter} onCheckedChange={setExportWithJuryFilter}>
                {t("participants.export.enableJuryFilter")}
              </CheckboxItem>
            </div>

            {exportWithJuryFilter && (
              <div className="space-y-3 pl-6 border-l-2 border-muted">
                <p className="text-sm text-muted-foreground">
                  {t("participants.export.juryFilterDescription")}
                </p>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {availableJuries.map((juryId) => (
                    <CheckboxItem
                      key={juryId}
                      checked={selectedJuriesForExport.includes(juryId)}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setSelectedJuriesForExport((prev) => [...prev, juryId]);
                        } else {
                          setSelectedJuriesForExport((prev) => prev.filter((id) => id !== juryId));
                        }
                      }}
                    >
                      {juryNames.get(juryId) || `Jury ${juryId}`}
                    </CheckboxItem>
                  ))}
                </div>

                {selectedJuriesForExport.length > 0 && (
                  <div className="text-sm text-muted-foreground">
                    {t("participants.export.selectedJuries", {
                      count: selectedJuriesForExport.length,
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end space-x-2 pt-4">
            <Button variant="outline" onClick={closeExportDialog}>
              {t("participants.export.cancel")}
            </Button>
            <Button
              onClick={() => {
                if (evaluationConfig) {
                  exportMutation.mutate({
                    config: evaluationConfig,
                    onlyJuries: exportWithJuryFilter ? selectedJuriesForExport : [],
                  });
                }
                closeExportDialog();
              }}
              disabled={exportMutation.isPending || (exportWithJuryFilter && selectedJuriesForExport.length === 0)}
              className="flex items-center gap-2"
            >
              <Download className="h-4 w-4" />
              {exportMutation.isPending ? t("participants.export.exporting") : t("participants.export.export")}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
