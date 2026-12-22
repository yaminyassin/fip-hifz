import { useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import type { Participant } from "@/models/models";
import { useTranslation } from "react-i18next";
import {
  createParticipant,
  updateParticipant,
  type ParticipantDetails,
} from "@/services/participants";
import { useEvent } from "@/contexts/EventContext";
import { describeError } from "@/lib/describeError";
import { notifySuccess, NOTIFY_KEYS } from "@/lib/notify";
import { Input } from "@/components/shadcn/input";
import { Button } from "@/components/shadcn/button";
import { useMutation } from "@tanstack/react-query";
import { Label } from "@/components/shadcn/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import { Upload, X } from "lucide-react";
import { getAvailableCountries, getFlagForCountry } from "@/lib/countryUtils";
import {
  generateParticipantId,
  participantIdValidationError,
} from "@/lib/participantId";
import { readAndResizePhoto, toPhotoDataUrl } from "@/lib/photo";
import { useParticipantPhoto } from "@/hooks/useParticipantPhoto";
import {
  isParticipantCategoryValid,
  participantCategoryOptions,
} from "./participantFormCategories";

// Available days and times for scheduling. The labels are part of what is stored,
// so they are not translated.
const AVAILABLE_DAYS = [
  { value: "S1", label: "Monday" },
  { value: "S2", label: "Tuesday" },
  { value: "S3", label: "Wednesday" },
  { value: "S4", label: "Thursday" },
  { value: "S5", label: "Friday" },
  { value: "S6", label: "Saturday" },
  { value: "S7", label: "Sunday" },
];

const AVAILABLE_TIMES = [
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
];

/** Reads the format this form writes, like "S6: Saturday afternoon". */
function parseSchedule(scheduled: string): { day: string; time: string } {
  const match = scheduled.trim().match(/^(S\d+):\s*\w+\s+(\w+)$/i);
  return match ? { day: match[1].toUpperCase(), time: match[2].toLowerCase() } : { day: "", time: "" };
}

interface ParticipantFormProps {
  participant?: Participant;
  onSuccess: () => void;
  onCancel: () => void;
}

export const ParticipantForm = ({
  participant,
  onSuccess,
  onCancel,
}: ParticipantFormProps) => {
  const { t } = useTranslation();
  const {
    currentEvent,
    evaluationConfig,
    evaluationConfigStatus,
  } = useEvent();
  const categoryOptions = participantCategoryOptions(evaluationConfig);
  const isEditing = !!participant;
  const { photo: storedPhoto, isLoading: isLoadingPhoto } = useParticipantPhoto(participant);

  // `photo` is separate, so that editing something else neither overwrites nor
  // uploads it again.
  const [formData, setFormData] = useState<Omit<ParticipantDetails, "photo">>({
    name: participant?.name || "",
    age: participant?.age || 0,
    country: participant?.country || "",
    category: participant?.category || "",
    school: participant?.school || "",
    scheduled: participant?.scheduled || "",
    flag:
      participant?.flag ||
      (participant?.country
        ? getFlagForCountry(participant.country) || ""
        : ""),
    parentsName: participant?.parentsName || "",
    phoneNum: participant?.phoneNum || "",
    email: participant?.email || "",
  });
  const [photoDraft, setPhotoDraft] = useState<string | undefined>(undefined);

  // A schedule this form cannot read (events may number their participants
  // instead) shows no day and time, and is kept until both are chosen.
  const [schedule, setSchedule] = useState(() => parseSchedule(participant?.scheduled ?? ""));

  const handleScheduleChange = (change: Partial<typeof schedule>) => {
    const next = { ...schedule, ...change };
    setSchedule(next);
    const day = AVAILABLE_DAYS.find(({ value }) => value === next.day);
    if (day && next.time) {
      setFormData((prev) => ({ ...prev, scheduled: `${day.value}: ${day.label} ${next.time}` }));
    }
  };

  const photoPreview = toPhotoDataUrl(photoDraft !== undefined ? photoDraft : storedPhoto);

  const [isPhotoDragOver, setIsPhotoDragOver] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});

  const clearError = (field: string) =>
    setErrors((current) => ({ ...current, [field]: "" }));

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value, type } = e.target;
    clearError(name);
    setFormData((prev) => ({ ...prev, [name]: type === "number" ? parseInt(value) || 0 : value }));
  };

  const handleCategoryChange = (value: string) => {
    clearError("category");
    setFormData((prev) => ({ ...prev, category: value }));
  };

  const handlePhotoUpload = async (file: File) => {
    const result = await readAndResizePhoto(file);
    if ("errorKey" in result) {
      setErrors((current) => ({ ...current, photo: t(result.errorKey) }));
      return;
    }
    setPhotoDraft(result.photo);
    clearError("photo");
  };

  const handlePhotoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handlePhotoUpload(file);
  };

  const handlePhotoDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsPhotoDragOver(false);

    const file = e.dataTransfer.files[0];
    if (file) void handlePhotoUpload(file);
  };

  const handlePhotoDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsPhotoDragOver(true);
  };

  const handlePhotoDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsPhotoDragOver(false);
  };

  const handleRemovePhoto = () => {
    setPhotoDraft("");
  };

  const handleCountryChange = (countryName: string) => {
    clearError("country");
    const flagEmoji = getFlagForCountry(countryName) || "";
    setFormData((prev) => ({
      ...prev,
      country: countryName,
      flag: flagEmoji,
    }));
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim()) {
      newErrors.name = t("admin.participants.errors.nameRequired");
    } else if (!isEditing) {
      // Editing keeps the existing document id (no rename), so only a new
      // participant's name has to yield a valid id.
      const idError = participantIdValidationError(generateParticipantId(formData.name));
      if (idError) newErrors.name = idError;
    }

    if (formData.age <= 0) {
      newErrors.age = t("admin.participants.errors.invalidAge");
    }

    if (!formData.country.trim()) {
      newErrors.country = t("admin.participants.errors.countryRequired");
    }

    if (!formData.category.trim()) {
      newErrors.category = t("admin.participants.errors.categoryRequired");
    } else if (
      evaluationConfigStatus !== "ready" ||
      !isParticipantCategoryValid(evaluationConfig, formData.category)
    ) {
      newErrors.category = t("admin.participants.errors.categoryInvalid");
    }

    if (formData.email && !/^\S+@\S+\.\S+$/.test(formData.email)) {
      newErrors.email = t("admin.participants.errors.invalidEmail");
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // The listener in useParticipants brings the saved participant back.
  const save = useMutation({
    mutationFn: async ({ eventId, details }: { eventId: string; details: ParticipantDetails }) => {
      if (participant) {
        await updateParticipant(eventId, participant.id, details);
      } else {
        await createParticipant(eventId, {
          ...details,
          isDone: false,
          isActive: false,
          activeQuestion: 0,
        });
      }
    },
    // Creating is not idempotent: a retry could add the participant twice.
    retry: false,
    onSuccess: (_result, { details }) => {
      notifySuccess({
        key: NOTIFY_KEYS.participantSave,
        title: isEditing
          ? t("admin.participants.updatedTitle")
          : t("admin.participants.createdTitle"),
        description: t("admin.participants.savedDesc", { name: details.name }),
      });
      onSuccess();
    },
    onError: (error) => console.error("Error saving participant:", error),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (validateForm() && currentEvent) {
      const details: ParticipantDetails = {
        ...formData,
        ...(photoDraft !== undefined
          ? { photo: photoDraft }
          : !isEditing
            ? { photo: "" }
            : {}),
      };
      save.mutate({ eventId: currentEvent, details });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="*:not-first:mt-2">
          <Label htmlFor="name">{t("admin.participants.form.name")}</Label>
          <Input
            id="name"
            name="name"
            value={formData.name}
            onChange={handleChange}
            className={errors.name ? "border-red-500" : ""}
          />
          {errors.name && <p className="text-red-500 text-sm">{errors.name}</p>}
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="age">{t("admin.participants.form.age")}</Label>
          <Input
            id="age"
            name="age"
            type="number"
            min="1"
            max="150"
            step="1"
            value={formData.age || ""}
            onChange={handleChange}
            className={errors.age ? "border-red-500" : ""}
            placeholder={t("admin.participants.form.agePlaceholder")}
          />
          {errors.age && <p className="text-red-500 text-sm">{errors.age}</p>}
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="email">{t("admin.participants.form.email")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            value={formData.email || ""}
            onChange={handleChange}
            className={errors.email ? "border-red-500" : ""}
          />
          {errors.email && (
            <p className="text-red-500 text-sm">{errors.email}</p>
          )}
        </div>

        <div className="*:not-first:mt-2 md:col-span-2">
          <Label htmlFor="country">{t("admin.participants.form.country")}</Label>
          <Select value={formData.country} onValueChange={handleCountryChange}>
            <SelectTrigger id="country" className={errors.country ? "border-red-500" : ""}>
              <SelectValue placeholder={t("admin.participants.form.countryPlaceholder")}>
                {formData.country ? (
                  <div className="flex items-center gap-2">
                    <span className="text-lg">
                      {getFlagForCountry(formData.country)}
                    </span>
                    <span>{formData.country}</span>
                  </div>
                ) : (
                  t("admin.participants.form.countryPlaceholder")
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-60 overflow-y-auto">
              {getAvailableCountries().map((country) => (
                <SelectItem key={country.name} value={country.name}>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{country.flag}</span>
                    <span>{country.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.country && (
            <p className="text-red-500 text-sm">{errors.country}</p>
          )}
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="category">
            {t("admin.participants.form.category")}
          </Label>
          <Select
            value={formData.category}
            onValueChange={handleCategoryChange}
            disabled={evaluationConfigStatus !== "ready"}
          >
            <SelectTrigger id="category" className={errors.category ? "border-red-500" : ""}>
              <SelectValue placeholder={t("admin.participants.form.categoryPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {categoryOptions.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.category && (
            <p className="text-red-500 text-sm">{errors.category}</p>
          )}
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="school">{t("admin.participants.form.school")}</Label>
          <Input
            id="school"
            name="school"
            value={formData.school}
            onChange={handleChange}
          />
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="parentsName">
            {t("admin.participants.form.parentsName")}
          </Label>
          <Input
            id="parentsName"
            name="parentsName"
            value={formData.parentsName}
            onChange={handleChange}
          />
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="phoneNum">
            {t("admin.participants.form.phoneNum")}
          </Label>
          <Input
            id="phoneNum"
            name="phoneNum"
            value={formData.phoneNum}
            onChange={handleChange}
          />
        </div>

        <div className="*:not-first:mt-2 md:col-span-2">
          <span className="text-sm font-medium leading-none">
            {t("admin.participants.form.photo")}
          </span>
          <div
            className={`border-2 border-dashed rounded-lg p-6 transition-colors ${
              isPhotoDragOver
                ? "border-primary bg-primary/5"
                : "border-gray-300 hover:border-gray-400"
            }`}
            onDrop={handlePhotoDrop}
            onDragOver={handlePhotoDragOver}
            onDragLeave={handlePhotoDragLeave}
          >
            {isLoadingPhoto && photoDraft === undefined ? (
              <div className="text-center text-sm text-muted-foreground py-4">
                {t("common.loading")}
              </div>
            ) : photoPreview ? (
              <div className="flex items-center justify-center space-x-4">
                <div className="w-24 h-24 border rounded overflow-hidden">
                  <img
                    src={photoPreview}
                    alt={t("admin.participants.form.photoAlt")}
                    className="w-full h-full object-cover"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRemovePhoto}
                  className="flex items-center gap-2"
                >
                  <X className="w-4 h-4" />
                  {t("admin.participants.form.removePhoto")}
                </Button>
              </div>
            ) : (
              <div className="text-center">
                <input
                  type="file"
                  className="hidden"
                  id="photo-file-input"
                  accept="image/*"
                  onChange={handlePhotoFileChange}
                />
                <label
                  htmlFor="photo-file-input"
                  className="flex flex-col items-center justify-center cursor-pointer"
                >
                  <Upload className="h-10 w-10 text-gray-400 mb-2" />
                  <span className="text-sm text-muted-foreground">
                    {t("admin.participants.form.dropPhoto")}
                  </span>
                  <span className="mt-1 text-xs text-muted-foreground">
                    {t("admin.participants.form.photoSizeLimit")}
                  </span>
                </label>
              </div>
            )}
          </div>
          {errors.photo && (
            <p className="text-red-500 text-sm" role="alert">
              {errors.photo}
            </p>
          )}
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="scheduledDay">
            {t("admin.participants.form.scheduledDay")}
          </Label>
          <Select value={schedule.day} onValueChange={(day) => handleScheduleChange({ day })}>
            <SelectTrigger id="scheduledDay">
              <SelectValue placeholder={t("admin.participants.form.dayPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {AVAILABLE_DAYS.map((day) => (
                <SelectItem key={day.value} value={day.value}>
                  {day.value}: {day.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="*:not-first:mt-2">
          <Label htmlFor="scheduledTime">
            {t("admin.participants.form.scheduledTime")}
          </Label>
          <Select value={schedule.time} onValueChange={(time) => handleScheduleChange({ time })}>
            <SelectTrigger id="scheduledTime">
              <SelectValue placeholder={t("admin.participants.form.timePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {AVAILABLE_TIMES.map((time) => (
                <SelectItem key={time.value} value={time.value}>
                  {time.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {save.isError && (
        <p role="alert" className="text-red-500 text-sm">
          {t("admin.participants.saveFailedDesc", {
            name: formData.name,
            reason: describeError(save.error, t),
          })}
        </p>
      )}

      <div className="flex justify-end space-x-4 pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          className="border-2 shadow-xs"
        >
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={save.isPending}
          className="border-2 border-primary shadow-xs"
        >
          {isEditing ? t("common.save") : t("common.create")}
        </Button>
      </div>
    </form>
  );
};
