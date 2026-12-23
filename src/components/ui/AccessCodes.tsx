import type { ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import { Card } from "@/components/shadcn/card";
import { formatAccessCode } from "@/lib/accessCode";
import { describeError } from "@/lib/describeError";
import { NOTIFY_KEYS, notifyError, notifySuccess } from "@/lib/notify";
import {
  loadAccessCodes,
  replaceAccessCode,
  type AccessCodes,
  type EventRole,
} from "@/services/eventAccess";

const ROLES: readonly EventRole[] = ["organiser", "juror"];

export function AccessCodeList({
  codes,
  actionFor,
}: {
  codes: AccessCodes;
  actionFor?: (role: EventRole) => ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <dl className="space-y-3">
      {ROLES.map((role) => (
        <div key={role} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <dt className="text-sm text-muted-foreground">{t(`accessCodes.${role}`)}</dt>
            <dd className="font-mono text-xl select-all" data-testid={`access-code-${role}`}>
              {formatAccessCode(codes[`${role}Code`])}
            </dd>
          </div>
          {actionFor?.(role)}
        </div>
      ))}
    </dl>
  );
}

/** Hidden until asked for: this page may be on a projector. */
export function AccessCodesCard({ eventId }: { eventId: string }) {
  const { t } = useTranslation();

  const codes = useMutation({
    mutationFn: (replaced: EventRole | null) =>
      replaced ? replaceAccessCode(eventId, replaced) : loadAccessCodes(eventId),
    onSuccess: (_codes, replaced) => {
      if (replaced) {
        notifySuccess({ key: NOTIFY_KEYS.accessCodes, title: t("accessCodes.replaced") });
      }
    },
    onError: (error) => {
      console.error("Error with the access codes:", error);
      notifyError({
        key: NOTIFY_KEYS.accessCodes,
        title: t("accessCodes.failed"),
        description: describeError(error, t),
      });
    },
  });

  const handleReplace = (role: EventRole) => {
    if (window.confirm(t(`accessCodes.confirmReplace.${role}`))) codes.mutate(role);
  };

  return (
    <Card className="p-6 space-y-4">
      <h2 className="text-lg font-semibold">{t("accessCodes.title")}</h2>
      <p className="text-sm text-gray-600">{t("accessCodes.description")}</p>
      {codes.data ? (
        <AccessCodeList
          codes={codes.data}
          actionFor={(role) => (
            <Button variant="outline" size="sm" onClick={() => handleReplace(role)}>
              {t(`accessCodes.replace.${role}`)}
            </Button>
          )}
        />
      ) : (
        <Button variant="outline" disabled={codes.isPending} onClick={() => codes.mutate(null)}>
          {t("accessCodes.show")}
        </Button>
      )}
    </Card>
  );
}
