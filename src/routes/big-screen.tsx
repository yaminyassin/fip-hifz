import { createFileRoute } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { QuranViewer } from "@/components/ui/QuranViewer";
import { useActiveParticipant } from "@/hooks/useActiveParticipant";
import { useParticipantPhoto } from "@/hooks/useParticipantPhoto";
import { toPhotoDataUrl } from "@/lib/photo";
import { User } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EvaluationConfigGate } from "@/components/EvaluationConfigGate";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import { useEvent } from "@/contexts/EventContext";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";

/**
 * The Juz range of the category, or its pages when the config has no Juz. Null
 * when the category is not in the config.
 */
function categoryRangeDisplay(
  config: EventEvaluationConfigV2 | null,
  categoryId: string
): { kind: "juz" | "pages"; value: string } | null {
  const slots = config?.categories[categoryId]?.questionSlots;
  if (!slots || slots.length === 0) return null;
  if (slots.every((s) => s.sourceJuzRange)) {
    const start = Math.min(...slots.map((s) => s.sourceJuzRange!.start));
    const end = Math.max(...slots.map((s) => s.sourceJuzRange!.end));
    return { kind: "juz", value: `${start} - ${end}` };
  }
  const start = Math.min(...slots.map((s) => s.pageRange.startPage));
  const end = Math.max(...slots.map((s) => s.pageRange.endPage));
  return { kind: "pages", value: `${start} - ${end}` };
}

function subscribeToResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

const useWindowHeight = () => useSyncExternalStore(subscribeToResize, () => window.innerHeight);

const BigScreen = () => {
  const { t } = useTranslation();
  const { evaluationConfig } = useEvent();
  const { data: participant, isLoading: isLoadingParticipant } =
    useActiveParticipant();
  const { photo, isLoading: isLoadingPhoto } = useParticipantPhoto(participant);
  const photoSrc = toPhotoDataUrl(photo);
  const containerHeight = useWindowHeight() - 48; // 48px for padding (24px top + 24px bottom)
  // Approximately 60% of the available height, which leaves the rest for the
  // participant details; 24px for the gap.
  const imageContainerHeight = Math.floor(containerHeight * 0.6) - 24;

  const assignedQuestions = participant?.assignedQuestions ?? [];
  const activeQuestion = participant?.activeQuestion;
  // 1-based; 0 when the active page is not one of the assigned ones.
  const questionNumber =
    activeQuestion === undefined ? 0 : assignedQuestions.indexOf(activeQuestion) + 1;

  return (
    <div
      className="min-h-screen bg-gray-200 p-6 overflow-hidden"
      style={{ height: `${containerHeight}px` }}
    >
      <div className="max-w-[1800px] mx-auto h-full">
        {/* Toasts are not shown on this page, see src/lib/notify.ts. */}
        <LiveUpdatesBanner variant="audience" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
          <div className="flex flex-col gap-6 h-full overflow-hidden">
            <div
              className="bg-white rounded-lg border-2 border-slate-800 overflow-hidden shadow-lg flex items-center justify-center"
              style={{ height: `${imageContainerHeight}px` }}
            >
              <div className="w-3/4 h-full flex items-center justify-center bg-slate-100 p-4">
                {isLoadingParticipant || isLoadingPhoto ? (
                  <div className="text-center text-slate-500">
                    {t("common.loading")}
                  </div>
                ) : participant ? (
                  photoSrc ? (
                    <img
                      src={photoSrc}
                      alt={participant.name}
                      className="max-w-full max-h-full object-contain"
                      style={{ maxHeight: `${imageContainerHeight - 32}px` }} // 32px for padding
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center w-full h-full">
                      <User className="h-48 w-48 text-slate-300 md:h-32 md:w-32 lg:h-40 lg:w-40 xl:h-48 xl:w-48" />
                      <p className="mt-4 text-slate-500 text-center">
                        {t("bigScreen.noPhoto")}
                      </p>
                    </div>
                  )
                ) : (
                  <div className="flex items-center justify-center w-full h-full">
                    <User className="h-48 w-48 text-slate-200 opacity-50 md:h-32 md:w-32 lg:h-40 lg:w-40 xl:h-48 xl:w-48" />
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-lg border-2 border-slate-800 p-4 md:p-6 shadow-lg overflow-auto grow">
              {isLoadingParticipant ? (
                <div className="text-center text-slate-500">
                  {t("common.loading")}
                </div>
              ) : participant ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="flex-1">
                      <h2 className="text-xl md:text-2xl font-bold">
                        {participant.name}
                      </h2>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-base md:text-lg">
                          {participant.country}
                        </span>
                        {participant.flag && (
                          <span className="text-xl md:text-2xl">
                            {participant.flag}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col items-end">
                      <div className="text-base md:text-lg font-semibold">
                        {t("participants.banner.age")}: {participant.age}
                      </div>
                      <div className="text-base md:text-lg">
                        {t("participants.banner.category")}:{" "}
                        {participant.category}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200">
                    <div>
                      <div className="text-sm text-slate-500 font-medium">
                        {t("participants.table.school")}
                      </div>
                      <div className="font-medium text-base md:text-lg">
                        {participant.school || "-"}
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-slate-500 font-medium">
                        {t("participants.table.questions")}
                      </div>
                      <div className="font-medium text-base md:text-lg">
                        {participant.assignedQuestions?.join(", ") || "-"}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-200">
                    <div className="grid grid-cols-3 gap-4">
                      <div className="text-center">
                        <div className="text-sm text-slate-500 font-medium">
                          {t("bigScreen.hafiz")}
                        </div>
                        <div className="font-bold text-base md:text-lg">
                          {participant.name.split(" ")[0]}
                        </div>
                      </div>
                      {(() => {
                        const range = categoryRangeDisplay(
                          evaluationConfig,
                          participant.category
                        );
                        return (
                          <div className="text-center">
                            <div className="text-sm text-slate-500 font-medium">
                              {range?.kind === "pages"
                                ? t("bigScreen.pages")
                                : t("bigScreen.juz")}
                            </div>
                            <div className="font-bold text-base md:text-lg">
                              {range?.value ?? "-"}
                            </div>
                          </div>
                        );
                      })()}
                      <div className="text-center">
                        <div className="text-sm text-slate-500 font-medium">
                          {t("participants.banner.age")}
                        </div>
                        <div className="font-bold text-base md:text-lg">
                          {participant.age}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center text-slate-500 py-8">
                  {t("participants.banner.noParticipant")}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-4 items-center h-full overflow-hidden">
            <div className="grow overflow-hidden">
              <QuranViewer
                pageNumber={activeQuestion ?? 1}
                questionNumber={questionNumber || undefined}
                hasAssignedQuestions={assignedQuestions.length > 0}
                preloadPages={assignedQuestions}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function PrewarmBigScreen() {
  const { data: participant } = useActiveParticipant();
  useParticipantPhoto(participant);
  return null;
}

const RouteComponent = () => {
  const { evaluationConfigStatus } = useEvent();
  return (
    <>
      {evaluationConfigStatus === "loading" ? <PrewarmBigScreen /> : null}
      <EvaluationConfigGate>
        <BigScreen />
      </EvaluationConfigGate>
    </>
  );
};

export const Route = createFileRoute("/big-screen")({
  component: RouteComponent,
});
