import { useTranslation } from "react-i18next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shadcn/card";
import { Progress } from "@/components/shadcn/progress";
import { useState } from "react";
import {
  Award,
  Star,
  Medal,
  Users,
  Zap,
  BookOpenCheck,
  Filter,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import { useEvent } from "@/contexts/EventContext";
import { orderedEntries } from "@/evaluation/configHelpers";
import type { ParticipantWithScores } from "@/hooks/useParticipants";
import {
  averageAdjustmentTotal,
  averageSectionImpacts,
  compareByScoreDescending,
  isRanked,
  sectionAchievement,
} from "@/lib/participantScores";

interface ParticipantScoreVisualizationsProps {
  participants: ParticipantWithScores[];
}

function average(values: readonly number[]): number {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export const ParticipantScoreVisualizations = ({
  participants,
}: ParticipantScoreVisualizationsProps) => {
  const { t } = useTranslation();
  const { evaluationConfig } = useEvent();
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const categoryIds = evaluationConfig ? Object.keys(evaluationConfig.categories).sort() : [];
  const rankedParticipants = participants
    .filter((p) => isRanked(p) && (categoryFilter === "all" || p.category === categoryFilter))
    .sort(compareByScoreDescending);
  const topParticipants = rankedParticipants.slice(0, 5);

  // Averaged over every question of every jury of every ranked participant.
  const sectionImpacts = evaluationConfig
    ? averageSectionImpacts(evaluationConfig, rankedParticipants)
    : {};
  const sections = (evaluationConfig ? orderedEntries(evaluationConfig.questionTypes) : []).map(
    ([id, section]) => ({
      id,
      label: section.label.default,
      retention: sectionAchievement(section, sectionImpacts[id]).percent,
    })
  );
  const strongestSection = sections.reduce<(typeof sections)[number] | null>(
    (best, section) => (best && best.retention >= section.retention ? best : section),
    null
  );

  const bonuses = rankedParticipants.map((participant) => ({
    participant,
    bonus: averageAdjustmentTotal(participant),
  }));
  const topBonuses = bonuses
    .filter(({ bonus }) => bonus > 0)
    .sort((a, b) => b.bonus - a.bonus)
    .slice(0, 5);
  const averageBonus = average(bonuses.map(({ bonus }) => bonus));
  const averageFinalScore = average(rankedParticipants.map(({ finalScore }) => finalScore));

  const countScores = (from: number, below: number) =>
    rankedParticipants.filter(({ finalScore }) => finalScore >= from && finalScore < below).length;
  const scoreDistribution = [
    { label: `${t("participants.visualizations.excellent")} (90-100%)`, count: countScores(90, Infinity), barClass: "bg-emerald-100" },
    { label: `${t("participants.visualizations.veryGood")} (80-89%)`, count: countScores(80, 90), barClass: "bg-blue-100" },
    { label: `${t("participants.visualizations.good")} (70-79%)`, count: countScores(70, 80), barClass: "bg-sky-100" },
    { label: `${t("participants.visualizations.average")} (60-69%)`, count: countScores(60, 70), barClass: "bg-orange-100" },
    { label: `${t("participants.visualizations.belowAverage")} (<60%)`, count: countScores(-Infinity, 60), barClass: "bg-red-100" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <h2 className="text-2xl font-bold">{t("participants.visualizations.title")}</h2>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">{t("participants.filter.by_category")}</span>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[180px]">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4" />
                <SelectValue placeholder={t("participants.filter.all_categories")} />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("participants.filter.all_categories")}</SelectItem>
              {categoryIds.map((id) => (
                <SelectItem key={id} value={id}>
                  {id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {rankedParticipants.length > 0 ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-amber-500" />
                  {t("participants.visualizations.topPerformers")}
                </CardTitle>
                <CardDescription>{t("participants.visualizations.topPerformersDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {topParticipants.map((participant, i) => (
                    <div key={participant.id} className="flex items-center gap-3">
                      <div className="flex-none w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold">
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-baseline mb-1 gap-2">
                          <div className="truncate">
                            <span className="text-sm font-medium">{participant.name}</span>
                            <span className="ml-2 text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
                              {participant.category}
                            </span>
                          </div>
                          <p className="text-sm font-bold shrink-0">
                            {participant.finalScore.toFixed(2)} pts
                          </p>
                        </div>
                        <Progress value={participant.finalScore} className="h-2" />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {topBonuses.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-cyan-500" />
                    {t("participants.visualizations.topBonuses")}
                  </CardTitle>
                  <CardDescription>{t("participants.visualizations.topBonusesDesc")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {topBonuses.map(({ participant, bonus }, i) => (
                      <div key={participant.id} className="flex items-center gap-3">
                        <div className="flex-none w-6 h-6 rounded-full bg-cyan-500/10 text-cyan-500 flex items-center justify-center font-bold">
                          {i + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-baseline mb-1 gap-2">
                            <div className="truncate">
                              <span className="text-sm font-medium">{participant.name}</span>
                              <span className="ml-2 text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
                                {participant.category}
                              </span>
                            </div>
                            <p className="text-sm font-bold shrink-0">+{bonus.toFixed(1)} pts</p>
                          </div>
                          <Progress value={Math.min(100, (bonus / 5) * 100)} className="h-2 *:bg-cyan-500" />
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2">
                  <BookOpenCheck className="h-5 w-5 text-blue-500" />
                  {t("participants.visualizations.categoryPerformance")}
                </CardTitle>
                <CardDescription>{t("participants.visualizations.categoryPerformanceDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {sections.map(({ id, label, retention }) => (
                    <div key={id}>
                      <div className="flex justify-between items-baseline mb-1">
                        <p className="text-sm font-medium">{label}</p>
                        <p className="text-sm font-bold">{retention.toFixed(1)}%</p>
                      </div>
                      <Progress value={retention} className="h-2" />
                    </div>
                  ))}
                  <div className="border-t pt-4">
                    <div className="flex justify-between items-baseline">
                      <p className="text-sm font-medium text-green-600">
                        {t("participants.visualizations.avgBonus")}
                      </p>
                      <p className="text-sm font-bold text-green-600">
                        {averageBonus >= 0 ? "+" : ""}
                        {averageBonus.toFixed(1)} pts
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2">
                  <Medal className="h-5 w-5 text-indigo-500" />
                  {t("participants.visualizations.scoreDistribution")}
                </CardTitle>
                <CardDescription>{t("participants.visualizations.scoreDistributionDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {scoreDistribution.map(({ label, count, barClass }) => (
                    <div key={barClass}>
                      <div className="flex justify-between items-baseline mb-1">
                        <p className="text-sm font-medium">{label}</p>
                        <p className="text-sm font-bold">{count}</p>
                      </div>
                      <Progress
                        value={(count / rankedParticipants.length) * 100}
                        className={`h-2 ${barClass}`}
                      />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("participants.visualizations.averageScore")}
                    </p>
                    <p className="text-3xl font-bold mt-1">{averageFinalScore.toFixed(1)}</p>
                  </div>
                  <div className="h-12 w-12 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                    <Star className="h-6 w-6 text-blue-500 dark:text-blue-300" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("participants.visualizations.highestScore")}
                    </p>
                    <p className="text-3xl font-bold mt-1">
                      {rankedParticipants[0]?.finalScore.toFixed(1)} pts
                    </p>
                  </div>
                  <div className="h-12 w-12 rounded-full bg-emerald-100 dark:bg-emerald-900 flex items-center justify-center">
                    <Zap className="h-6 w-6 text-emerald-500 dark:text-emerald-300" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("participants.visualizations.evaluatedParticipants")}
                    </p>
                    <p className="text-3xl font-bold mt-1">{rankedParticipants.length}</p>
                  </div>
                  <div className="h-12 w-12 rounded-full bg-purple-100 dark:bg-purple-900 flex items-center justify-center">
                    <Users className="h-6 w-6 text-purple-500 dark:text-purple-300" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {strongestSection && (
              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">
                        {t("participants.visualizations.strongestCategory")}
                      </p>
                      <p className="text-3xl font-bold mt-1">{strongestSection.label}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {strongestSection.retention.toFixed(1)}% {t("participants.visualizations.retentionRate")}
                      </p>
                    </div>
                    <div className="h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-900 flex items-center justify-center">
                      <BookOpenCheck className="h-6 w-6 text-amber-500 dark:text-amber-300" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </>
      ) : (
        <Card className="mb-8">
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                {t("participants.visualizations.noParticipantsFound")}
              </h3>
              <p className="text-muted-foreground">
                {categoryFilter === "all"
                  ? t("participants.visualizations.noParticipantsWithScores")
                  : t("participants.visualizations.noParticipantsInCategory", { category: categoryFilter })}
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
