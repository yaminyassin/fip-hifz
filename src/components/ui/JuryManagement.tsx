import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useJuryMembers } from "@/hooks/useJuryMembers";
import type { Jury } from "@/models/models";
import { Button } from "@/components/shadcn/button";
import { JuryForm } from "./JuryForm";
import { deleteJury } from "@/services/jury";
import { useEvent } from "@/contexts/EventContext";
import { describeError } from "@/lib/describeError";
import { notifyError, NOTIFY_KEYS } from "@/lib/notify";
import { PlusCircle, Edit, Trash } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/shadcn/input";

export const JuryManagement = () => {
  const { t } = useTranslation();
  const { currentEvent } = useEvent();
  const { data: juryMembers = [], isLoading } = useJuryMembers();

  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingJury, setEditingJury] = useState<Jury | null>(null);

  const filteredJuryMembers = juryMembers.filter((jury) =>
    (jury.name?.toLowerCase() || "").includes(searchQuery.toLowerCase())
  );

  const handleAddNewClick = () => {
    setShowAddForm(true);
    setEditingJury(null);
  };

  const handleEditClick = (jury: Jury) => {
    setEditingJury(jury);
    setShowAddForm(true);
  };

  // The listener in useJuryMembers takes the deleted member off the list.
  const deleteMutation = useMutation({
    mutationFn: async (jury: Jury) => {
      if (!currentEvent) throw new Error("No event selected");
      await deleteJury(currentEvent, jury.id);
    },
    onError: (error, jury) => {
      console.error("Error deleting jury member:", error);
      notifyError({
        key: NOTIFY_KEYS.juryManage,
        title: t("admin.jury.deleteFailedTitle"),
        description: t("admin.jury.actionFailedDesc", { name: jury.name, reason: describeError(error, t) }),
      });
    },
  });

  const handleDeleteClick = (jury: Jury) => {
    if (window.confirm(t("admin.jury.confirmDelete"))) deleteMutation.mutate(jury);
  };

  const handleFormClose = () => {
    setShowAddForm(false);
    setEditingJury(null);
  };

  if (isLoading) {
    return (
      <div className="p-4 text-center">{t("common.loading")}</div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-semibold">
          {t("admin.jury.title")}
        </h2>
        <div className="flex space-x-4">
          <Button
            onClick={handleAddNewClick}
            className="flex items-center gap-2 border-2 border-primary shadow-xs"
          >
            <PlusCircle className="w-4 h-4" />
            {t("admin.jury.addNew")}
          </Button>
        </div>
      </div>

      <div className="relative w-full md:w-72">
        <Input
          placeholder={t("admin.jury.search")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full divide-y divide-gray-200">
          <thead className="bg-muted">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                {t("admin.jury.table.name")}
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                {t("admin.jury.table.currentQuestion")}
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                {t("admin.jury.table.status")}
              </th>
              <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                {t("admin.jury.table.actions")}
              </th>
            </tr>
          </thead>
          <tbody className="bg-card divide-y divide-gray-200">
            {filteredJuryMembers.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-4 text-center text-sm text-muted-foreground"
                >
                  {t("admin.jury.noJuryMembers")}
                </td>
              </tr>
            ) : (
              filteredJuryMembers.map((jury) => (
                <tr key={jury.id} className="hover:bg-muted/50">
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    {jury.name}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    {jury.currentQuestion}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <span
                      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${
                        jury.hasFinishedEvaluating
                          ? "bg-green-100 text-green-800"
                          : "bg-yellow-100 text-yellow-800"
                      }`}
                    >
                      {jury.hasFinishedEvaluating
                        ? t("jury.actions.completed")
                        : t("jury.messages.inProgress")}
                    </span>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-right">
                    <div className="flex justify-end space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleEditClick(jury)}
                        className="h-8 w-8 p-0 border-2"
                        aria-label={t("common.edit")}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteClick(jury)}
                        className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 border-2 border-red-200 hover:border-red-500"
                        aria-label={t("common.delete")}
                      >
                        <Trash className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showAddForm && (
        <Modal
          title={editingJury ? t("admin.jury.editJury") : t("admin.jury.addNewJury")}
          onClose={handleFormClose}
        >
          <JuryForm
            jury={editingJury || undefined}
            onSuccess={handleFormClose}
            onCancel={handleFormClose}
          />
        </Modal>
      )}
    </div>
  );
};
