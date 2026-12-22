import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import backgroundImage from "@/assets/randomizer/background.webp";
import { ParticipantBanner } from "@/components/ui/ParticipantBanner";

/**
 * Writes to the text node directly: a React render per card and tick is too
 * much.
 */
function RollingNumber() {
  const spanRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      if (spanRef.current) {
        spanRef.current.textContent = String(Math.floor(Math.random() * 600) + 1);
      }
    }, 50);
    return () => clearInterval(interval);
  }, []);

  return <span ref={spanRef}>...</span>;
}

function QuestionCard({ questionNumber, page }: { questionNumber: number; page: number }) {
  const { t } = useTranslation();

  return (
    <div className="w-48 h-48 flex flex-col items-center justify-center shadow-lg border border-[#5E618B80] p-4">
      <div className="flex flex-col items-center justify-center space-y-4 w-full">
        <div className="text-2xl sm:text-3xl lg:text-4xl text-[#3D435D] text-center whitespace-nowrap">
          {t("randomizer.questionLabel", { number: questionNumber })}
        </div>
        <div className="flex items-center justify-center rounded-lg border-2 border-[#9DA3AE] px-6 py-3 shadow-xs min-w-[100px]">
          <span className="font-cera text-2xl sm:text-3xl lg:text-4xl font-bold text-[#2F3046]">
            {page === 0 ? <RollingNumber /> : page}
          </span>
        </div>
      </div>
    </div>
  );
}

interface QuestionBoardProps {
  categoryId: string;
  /** The category's artwork, if the event has any. */
  assetRef: string | undefined;
  /** The page of every question; 0 while it is not drawn. */
  pages: readonly number[];
}

export function QuestionBoard({ categoryId, assetRef, pages }: QuestionBoardProps) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-6 md:gap-8 grow bg-[#FFFEFA] p-8">
      {assetRef && (
        <img
          src={assetRef}
          alt={t("randomizer.categoryAltText", { category: categoryId })}
          className="w-[260px] object-contain"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}

      {pages.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-8 w-full max-w-4xl mx-auto grow">
          {pages.map((page, index) => (
            <QuestionCard key={index} questionNumber={index + 1} page={page} />
          ))}
        </div>
      ) : (
        <div className="text-lg text-center text-gray-300 py-5">
          {t("randomizer.noQuestionsForCategory")}
        </div>
      )}
    </div>
  );
}

export function QuestionBoardMessage({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "error";
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-6 md:gap-8 grow">
      <div
        className={`text-xl text-center py-10 ${tone === "error" ? "text-red-300" : "text-gray-300"}`}
      >
        {children}
      </div>
    </div>
  );
}

export function QuestionBoardLayout({
  isLoading,
  notice,
  children,
}: {
  isLoading: boolean;
  /** Shown above the participant banner. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const style = { backgroundImage: `url(${backgroundImage})` };

  if (isLoading) {
    return (
      <div
        style={style}
        className="min-h-screen bg-cover bg-center flex items-center justify-center p-4"
      >
        <div className="bg-[#414361] text-white rounded-xl shadow-2xl p-6 sm:p-8 md:p-10 w-full max-w-3xl lg:max-w-4xl flex flex-col items-center justify-center min-h-[400px]">
          <ParticipantBanner />
          <div className="text-xl text-center text-gray-300 py-10">{t("common.loading")}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={style}
      className="min-h-screen bg-cover bg-center flex items-center justify-center p-4 md:pt-10 md:pb-0 md:pl-16 md:pr-20"
    >
      <div className="bg-[#414361] rounded-xl shadow-2xl p-3 sm:p-8 md:p-10 w-full flex flex-col">
        <div className="mb-6 md:mb-8 space-y-4">
          {notice}
          <ParticipantBanner />
        </div>
        {children}
      </div>
    </div>
  );
}
