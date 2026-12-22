import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParticipantsList } from "@/hooks/useParticipantsList";
import type { Participant } from "@/models/models";
import { Button } from "@/components/shadcn/button";
import { ParticipantForm } from "./ParticipantForm";
import {
  deleteParticipant,
  resetAllParticipantStatuses,
} from "@/services/participants";
import { useEvent } from "@/contexts/EventContext";
import { describeError } from "@/lib/describeError";
import { notifyError, notifySuccess, NOTIFY_KEYS } from "@/lib/notify";
import { useMutation } from "@tanstack/react-query";
import { PlusCircle, Upload, Edit, Trash, RefreshCcw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/shadcn/input";
import { getFlagForCountry } from "@/lib/countryUtils";

export const ParticipantManagement = () => {
  const { t } = useTranslation();
  const { currentEvent } = useEvent();
  const { data: participants = [], isLoading } = useParticipantsList();

  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingParticipant, setEditingParticipant] =
    useState<Participant | null>(null);
  const [showExcelImportNotice, setShowExcelImportNotice] = useState(false);

  const resetStatusesMutation = useMutation({
    mutationFn: () => {
      if (!currentEvent) throw new Error('No event selected');
      return resetAllParticipantStatuses(currentEvent);
    },
    onSuccess: () => {
      notifySuccess({
        key: NOTIFY_KEYS.participantSave,
        title: t("admin.participants.resetStatusesDoneTitle"),
        description: t("admin.participants.resetStatusesDoneDesc"),
      });
    },
    onError: (error) => {
      console.error("Failed to reset participant statuses:", error);
      notifyError({
        key: NOTIFY_KEYS.participantSave,
        title: t("admin.participants.resetStatusesFailedTitle"),
        description: t("admin.participants.resetStatusesFailedDesc", {
          reason: describeError(error, t),
        }),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (participant: Participant) => {
      if (!currentEvent) throw new Error("No event selected");
      await deleteParticipant(currentEvent, participant.id);
    },
    onSuccess: (_result, { name }) => {
      notifySuccess({
        key: NOTIFY_KEYS.participantDelete,
        title: t("admin.participants.deletedTitle"),
        description: t("admin.participants.deletedDesc", { name }),
      });
    },
    onError: (error, { name }) => {
      console.error("Error deleting participant:", error);
      notifyError({
        key: NOTIFY_KEYS.participantDelete,
        title: t("admin.participants.deleteFailedTitle"),
        description: t("admin.participants.deleteFailedDesc", { name, reason: describeError(error, t) }),
      });
    },
  });

  const searched = searchQuery.toLowerCase();
  const filteredParticipants = participants.filter(({ name, country, category, school }) =>
    [name, country, category, school].some((value) => (value ?? "").toLowerCase().includes(searched))
  );

  const handleAddNewClick = () => {
    setShowAddForm(true);
    setEditingParticipant(null);
  };

  const handleEditClick = (participant: Participant) => {
    setEditingParticipant(participant);
    setShowAddForm(true);
  };

  const handleDeleteClick = (participant: Participant) => {
    if (window.confirm(t("admin.participants.confirmDelete"))) {
      deleteMutation.mutate(participant);
    }
  };

  const handleFormClose = () => {
    setShowAddForm(false);
    setEditingParticipant(null);
  };

  const handleResetStatusesClick = () => {
    if (window.confirm(t("admin.participants.confirmReset"))) {
      resetStatusesMutation.mutate();
    }
  };

  const renderTableContent = () => {
    if (isLoading) {
      return Array.from({ length: 5 }).map((_, index) => (
        <tr key={`loading-${index}`}>
          <td colSpan={6} className="px-4 py-4">
            <div className="h-4 bg-gray-200 rounded animate-pulse"></div>
          </td>
        </tr>
      ));
    }
    if (filteredParticipants.length === 0) {
      return (
        <tr>
          <td
            colSpan={6}
            className="px-4 py-4 text-center text-sm text-muted-foreground"
          >
            {searchQuery
              ? t("admin.participants.noSearchResults")
              : t("admin.participants.noParticipants")}
          </td>
        </tr>
      );
    }

    return filteredParticipants.map((participant) => (
      <tr key={participant.id} className="hover:bg-muted/50">
        <td className="px-4 py-4 whitespace-nowrap text-sm font-medium">
          {participant.name || "N/A"}
        </td>
        <td className="px-4 py-4 whitespace-nowrap text-sm">
          {participant.age || "N/A"}
        </td>
        <td className="px-4 py-4 whitespace-nowrap text-sm">
          <span className="inline-flex items-center gap-2">
            <span className="text-lg">{getFlagForCountry(participant.country) || "🌍"}</span>
            <span>{participant.country || "N/A"}</span>
          </span>
        </td>
        <td className="px-4 py-4 whitespace-nowrap text-sm">
          <span className="inline-flex rounded-full px-2 py-1 text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
            {participant.category || "N/A"}
          </span>
        </td>
        <td className="px-4 py-4 whitespace-nowrap text-sm">
          <div className="flex items-center space-x-2">
            <span
              className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${participant.isActive
                ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                : participant.isDone
                  ? "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200"
                  : "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200"
                }`}
            >
              {participant.isActive
                ? t("common.active")
                : participant.isDone
                  ? t("common.completed")
                  : t("common.inactive")}
            </span>
          </div>
        </td>
        <td className="px-4 py-4 whitespace-nowrap text-sm text-right">
          <div className="flex justify-end space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleEditClick(participant)}
              className="h-8 w-8 p-0 border-2"
              aria-label={t("common.edit")}
            >
              <Edit className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDeleteClick(participant)}
              className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 border-2 border-red-200 hover:border-red-500 dark:hover:bg-red-900/50"
              aria-label={t("common.delete")}
            >
              <Trash className="h-4 w-4" />
            </Button>
          </div>
        </td>
      </tr>
    ));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold">
          {t("admin.participants.title")}
        </h2>
        <div className="flex flex-wrap gap-4">
          <Button
            onClick={handleAddNewClick}
            className="flex items-center gap-2 border-2 border-primary shadow-xs"
          >
            <PlusCircle className="w-4 h-4" />
            {t("admin.participants.addNew")}
          </Button>
          <Button
            variant="outline"
            onClick={() => setShowExcelImportNotice(true)}
            className="flex items-center gap-2 border-2 shadow-xs"
          >
            <Upload className="w-4 h-4" />
            {t("admin.participants.importExcel")}
          </Button>
          <Button
            variant="outline"
            onClick={handleResetStatusesClick}
            disabled={resetStatusesMutation.isPending}
            className="flex items-center gap-2 border-2 shadow-xs text-amber-700 border-amber-300 hover:bg-amber-50 hover:text-amber-800 dark:text-amber-400 dark:border-amber-600 dark:hover:bg-amber-900/50 dark:hover:text-amber-300"
            aria-label={t("admin.participants.resetStatusesAria")}
          >
            <RefreshCcw className="w-4 h-4" />
            {resetStatusesMutation.isPending
              ? t("admin.participants.resettingStatuses")
              : t("admin.participants.resetStatuses")}
          </Button>
        </div>
      </div>

      <div className="relative w-full md:w-72">
        <Input
          placeholder={t("admin.participants.search")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full"
        />
      </div>

      {/* No sensitive columns: those details are only in the form. */}
      <div className="border-2 rounded-md overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead className="bg-muted">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t("admin.participants.table.name")}
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t("admin.participants.table.age")}
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t("admin.participants.table.country")}
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t("admin.participants.table.category")}
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t("admin.participants.table.status")}
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t("admin.participants.table.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="bg-card divide-y divide-gray-200 dark:divide-gray-700">
              {renderTableContent()}
            </tbody>
          </table>
        </div>
      </div>

      {showAddForm && (
        <Modal
          title={
            editingParticipant
              ? t("admin.participants.editParticipant")
              : t("admin.participants.addParticipant")
          }
          onClose={handleFormClose}
          className="max-w-4xl"
        >
          <ParticipantForm
            participant={editingParticipant || undefined}
            onSuccess={handleFormClose}
            onCancel={handleFormClose}
          />
        </Modal>
      )}

      {showExcelImportNotice && (
        <Modal
          title={t("admin.participants.importExcel")}
          onClose={() => setShowExcelImportNotice(false)}
        >
          <p className="text-muted-foreground">{t("admin.participants.importExcelUnavailable")}</p>
        </Modal>
      )}
    </div>
  );
};
