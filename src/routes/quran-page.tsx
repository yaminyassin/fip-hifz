import { createFileRoute } from "@tanstack/react-router";
import { QuranViewer } from "@/components/ui/QuranViewer";
import { useActiveParticipant } from "@/hooks/useActiveParticipant";
import { useTranslation } from "react-i18next";
import { Loader2, BookOpen, User } from "lucide-react";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";

const QuranPageContent = () => {
  const { t } = useTranslation();
  const { data: participant, isLoading: isLoadingParticipant } =
    useActiveParticipant();

  if (isLoadingParticipant) {
    return (
      <div className="min-h-screen bg-linear-to-b from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto" />
          <p className="text-lg text-muted-foreground">{t("common.loading")}</p>
        </div>
      </div>
    );
  }

  if (!participant) {
    return (
      <div className="min-h-screen bg-linear-to-b from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-6 max-w-md">
          <div className="mx-auto w-24 h-24 bg-slate-200 rounded-full flex items-center justify-center">
            <User className="h-12 w-12 text-slate-400" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold text-slate-700">
              {t("quranPage.noParticipant.title")}
            </h2>
            <p className="text-muted-foreground">
              {t("quranPage.noParticipant.description")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { activeQuestion } = participant;
  const assignedQuestions = participant.assignedQuestions ?? [];
  // 1-based; 0 when the active page is not one of the assigned ones.
  const questionNumber = assignedQuestions.indexOf(activeQuestion) + 1;

  if (!activeQuestion) {
    return (
      <div className="min-h-screen bg-linear-to-b from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-6 max-w-md">
          <div className="mx-auto w-24 h-24 bg-primary/10 rounded-full flex items-center justify-center">
            <BookOpen className="h-12 w-12 text-primary" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold text-slate-700">
              {t("quranPage.noQuestion.title")}
            </h2>
            <p className="text-muted-foreground">
              {t("quranPage.noQuestion.description")}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linear-to-b from-slate-50 to-slate-100 p-4">
      <div className="max-w-7xl mx-auto h-full">
        <div className="mb-6 bg-white rounded-lg shadow-xs border p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                <BookOpen className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-slate-800">
                  {participant.name}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {t("quranPage.category")}: {participant.category}
                  {assignedQuestions.length > 0 && (
                    <>
                      {" "}
                      • {t("quranPage.question")}{" "}
                      {questionNumber}/{assignedQuestions.length}
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-semibold text-slate-800">
                {t("quranPage.page")} {activeQuestion}
              </div>
              <div className="text-sm text-muted-foreground">
                {participant.country} {participant.flag}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-xs border overflow-hidden">
          <div
            className="h-full"
            style={{
              height: "calc(100vh - 180px)",
              minHeight: "600px",
            }}
          >
            <QuranViewer
              pageNumber={activeQuestion}
              questionNumber={questionNumber || undefined}
              hasAssignedQuestions={assignedQuestions.length > 0}
              preloadPages={assignedQuestions}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Above the content, which returns early while loading or without a
 * participant: a listener that dies before its first answer looks exactly like
 * that.
 */
const QuranPage = () => (
  <>
    <LiveUpdatesBanner variant="audience" />
    <QuranPageContent />
  </>
);

export const Route = createFileRoute("/quran-page")({
  component: QuranPage,
});
