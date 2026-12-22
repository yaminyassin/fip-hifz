import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Jury } from "@/models/models";
import { addJury, updateJury } from "@/services/jury";
import { useEvent } from "@/contexts/EventContext";
import { describeError } from "@/lib/describeError";
import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { Label } from "@/components/shadcn/label";

interface JuryFormProps {
  jury?: Jury;
  onSuccess: () => void;
  onCancel: () => void;
}

export const JuryForm = ({ jury, onSuccess, onCancel }: JuryFormProps) => {
  const { t } = useTranslation();
  const { currentEvent } = useEvent();
  const [name, setName] = useState(jury?.name ?? "");
  const [isNameMissing, setIsNameMissing] = useState(false);

  // The listener in useJuryMembers brings the saved member back.
  const save = useMutation({
    mutationFn: async (eventId: string) => {
      if (jury) {
        await updateJury(eventId, jury.id, { name });
      } else {
        await addJury(eventId, {
          name,
          currentQuestion: 1,
          hasFinishedEvaluating: false,
          isActive: true,
        });
      }
    },
    // Adding is not idempotent: a retry could add the member twice.
    retry: false,
    onSuccess,
    onError: (error) => console.error("Error saving jury member:", error),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setIsNameMissing(!name.trim());
    if (currentEvent && name.trim()) save.mutate(currentEvent);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <p className="text-sm text-muted-foreground">
        {jury ? t("admin.jury.editJuryDescription") : t("admin.jury.addJuryDescription")}
      </p>

      <div className="space-y-4">
        <div className="*:not-first:mt-2">
          <Label htmlFor="name">
            {t("admin.jury.form.name")}
          </Label>
          <Input
            id="name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("admin.jury.form.namePlaceholder")}
            className={isNameMissing ? "border-red-500" : ""}
          />
          {isNameMissing && (
            <p className="text-xs text-red-500">
              {t("validation.required")}
            </p>
          )}
        </div>
      </div>

      {save.isError && (
        <p role="alert" className="text-sm text-red-500">
          {t("admin.jury.actionFailedDesc", { name, reason: describeError(save.error, t) })}
        </p>
      )}

      <div className="flex justify-end space-x-4 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          className="border-2"
          disabled={save.isPending}
        >
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          className="border-2 border-primary shadow-xs"
          disabled={save.isPending}
        >
          {save.isPending
            ? t("common.saving")
            : jury
              ? t("common.update")
              : t("common.save")}
        </Button>
      </div>
    </form>
  );
};
