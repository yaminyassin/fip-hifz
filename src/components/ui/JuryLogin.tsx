import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { LiveUpdatesBanner } from "@/components/ui/LiveUpdatesBanner";
import { useEvent } from "@/contexts/EventContext";
import { useJuryMembers } from "@/hooks/useJuryMembers";
import type { Jury } from "@/models/models";
import {
  authenticateJury,
  setAuthenticatedJury,
} from "@/services/juryAuth";

interface JuryLoginProps {
  onLoginSuccess: (jury: Jury) => void;
}

export const JuryLogin = ({ onLoginSuccess }: JuryLoginProps) => {
  const { t } = useTranslation();
  const { currentEvent } = useEvent();
  const { data: juryMembers = [], isLoading } = useJuryMembers();
  const [searchQuery, setSearchQuery] = useState("");
  // Chosen from the list, waiting to be confirmed.
  const [selectedJury, setSelectedJury] = useState<Jury | null>(null);

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
  const filteredJuryMembers = juryMembers
    .filter((jury) => jury.name.toLocaleLowerCase().includes(normalizedQuery))
    .sort((left, right) => left.name.localeCompare(right.name));

  const login = useMutation({
    mutationFn: async ({ eventId, juryId }: { eventId: string; juryId: string }) => {
      const jury = await authenticateJury(eventId, juryId);
      // Stored before anyone is told, so a reload right after keeps the session.
      if (jury) setAuthenticatedJury(eventId, jury.id);
      return jury;
    },
    retry: false,
    onSuccess: (jury) => {
      if (jury) onLoginSuccess(jury);
    },
    onError: (error) => console.error("Authentication failed:", error),
  });

  const error = login.isError
    ? t("jury.login.error.failedDesc")
    : login.data === null
      ? t("jury.login.error.invalidDesc")
      : null;

  const select = (jury: Jury | null) => {
    setSelectedJury(jury);
    login.reset();
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    select(null);
  };

  return (
    <div className="min-h-screen bg-muted/40 p-4 sm:p-8">
      <section className="mx-auto w-full max-w-xl border border-border bg-background shadow-xs">
        <header className="flex items-center justify-between border-b-4 border-primary px-5 py-4 sm:px-6">
          <span className="font-semibold uppercase tracking-wide text-primary">
            {t("jury.login.station")}
          </span>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("jury.login.event")}
          </span>
        </header>

        <div className="space-y-6 p-5 sm:p-6">
          <LiveUpdatesBanner />
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              {t("jury.login.title")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("jury.login.subtitle")}
            </p>
          </div>

          <div className="*:not-first:mt-2">
            <label htmlFor="jury-search" className="text-sm font-semibold">
              {t("jury.login.searchLabel")}
            </label>
            <Input
              id="jury-search"
              type="search"
              autoComplete="off"
              placeholder={t("jury.login.placeholder")}
              value={searchQuery}
              onChange={(event) => handleSearchChange(event.target.value)}
              disabled={login.isPending}
              className="h-12 rounded-none border-2"
            />
          </div>

          <div
            className="divide-y border border-border"
            aria-live="polite"
            aria-busy={isLoading}
          >
            {isLoading ? (
              <p className="p-4 text-sm text-muted-foreground">
                {t("jury.login.loading")}
              </p>
            ) : filteredJuryMembers.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                {juryMembers.length === 0
                  ? t("jury.login.empty")
                  : t("jury.login.noMatches")}
              </p>
            ) : (
              filteredJuryMembers.map((jury) => (
                <div
                  key={jury.id}
                  className="flex min-h-16 items-center justify-between gap-4 bg-background px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold leading-tight">{jury.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("jury.login.member")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t("jury.login.selectMember", {
                      name: jury.name,
                    })}
                    onClick={() => select(jury)}
                    disabled={login.isPending}
                    className="shrink-0 rounded-none border-primary text-primary"
                  >
                    {t("jury.login.select")}
                  </Button>
                </div>
              ))
            )}
          </div>

          {selectedJury && (
            <div className="border-2 border-primary bg-primary/5 p-4">
              <h2 className="font-semibold">
                {t("jury.login.confirmTitle", { name: selectedJury.name })}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("jury.login.confirmDescription")}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => select(null)}
                  disabled={login.isPending}
                  className="h-11 rounded-none"
                >
                  {t("jury.login.chooseAgain")}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (currentEvent) {
                      login.mutate({ eventId: currentEvent, juryId: selectedJury.id });
                    }
                  }}
                  disabled={login.isPending}
                  className="h-11 rounded-none"
                >
                  {login.isPending
                    ? t("jury.login.loggingIn")
                    : t("jury.login.continue")}
                </Button>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
