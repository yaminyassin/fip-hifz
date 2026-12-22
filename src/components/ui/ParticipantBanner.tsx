import { Card } from "../shadcn/card";
import { useActiveParticipant } from "@/hooks/useActiveParticipant";
import { useTranslation } from "react-i18next";

/** Splits a name over two styles; the first half gets the odd word. */
function splitName(fullName: string): [string, string] {
  const words = fullName.trim().split(" ");
  const middle = Math.ceil(words.length / 2);
  return [words.slice(0, middle).join(" "), words.slice(middle).join(" ")];
}

export const ParticipantBanner = () => {
  const { data: activeParticipant, isLoading } = useActiveParticipant();
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <Card className="w-full shadow-lg bg-card/50 backdrop-blur-xs p-4">
        <div className="text-center text-muted-foreground">
          {t("participants.banner.loading")}
        </div>
      </Card>
    );
  }

  if (!activeParticipant) {
    return (
      <Card className="w-full shadow-lg bg-card/50 backdrop-blur-xs p-4">
        <div className="text-center text-muted-foreground">
          {t("participants.banner.noParticipant")}
        </div>
      </Card>
    );
  }

  const [firstNames, lastNames] = splitName(activeParticipant.name);

  return (
    <div className="flex flex-row flex-wrap items-center justify-between gap-x-6 gap-y-2 md:gap-8 grow bg-[#FFFEFA] p-4 sm:p-8">
      <div className="flex flex-row flex-wrap items-center">
        <span className="font-cera text-3xl md:text-4xl font-bold text-[#2F3046]">
          {firstNames}
        </span>
        {lastNames && (
          <>
            <div className="w-2 h-2 " />
            <span className="font-cera text-3xl md:text-4xl font-light text-[#2F3046]">
              {lastNames}
            </span>
          </>
        )}
      </div>

      {activeParticipant.flag && activeParticipant.country && (
        <div className="flex flex-row items-center gap-3">
          <span className="text-2xl md:text-3xl" aria-hidden="true">
            {activeParticipant.flag}
          </span>
          <span className="font-cera text-lg md:text-xl font-medium text-[#2F3046]">
            {activeParticipant.country}
          </span>
        </div>
      )}
    </div>
  );
};
