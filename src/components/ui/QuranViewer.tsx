import { preloadQuranPages, useQuranPage } from "@/hooks/useQuranPage";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

type QuranViewerProps = {
  pageNumber?: number;
  questionNumber?: number;
  hasAssignedQuestions?: boolean;
  /** Loaded once the visible page is there, so they do not slow it down. */
  preloadPages?: readonly number[];
};

export function QuranViewer({
  pageNumber,
  questionNumber,
  hasAssignedQuestions = true,
  preloadPages = [],
}: QuranViewerProps) {
  const { t } = useTranslation();

  const { url } = useQuranPage(pageNumber);
  // The image that failed to load; another page starts afresh.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const hasError = failedUrl !== null && failedUrl === url;

  if (!pageNumber) {
    return (
      <div className="flex items-center justify-center h-full w-full">
        <Loader2
          className="h-6 w-6 animate-spin text-primary"
          aria-label={t("common.loading")}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center bg-slate-300 border-2 border-slate-800 p-1 w-full h-full">
      <span className="pb-2 text-sm font-medium leading-none">
        {pageNumber !== undefined
          ? !hasAssignedQuestions
            ? `${t("randomizer.questionLabel", { number: pageNumber })} | ${t("jury.waitingForQuestions")}`
            : questionNumber
              ? t("randomizer.questionLabelWithPage", {
                  question: questionNumber,
                  page: pageNumber,
                })
              : t("randomizer.questionLabel", { number: pageNumber })
          : ""}
      </span>

      {(!url || hasError) && hasAssignedQuestions && (
        <div className="flex items-center justify-center h-full w-full">
          {t("randomizer.messages.noParticipant")}
        </div>
      )}

      {url && !hasError && (
        <div className="border-2 border-slate-800 flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
          <img
            src={url}
            onLoad={() => preloadQuranPages(preloadPages)}
            onError={() => setFailedUrl(url)}
            alt={t("randomizer.questionLabel", { number: pageNumber })}
            className="h-full w-full object-contain"
          />
        </div>
      )}
    </div>
  );
}
