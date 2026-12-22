import { useEffect } from "react";
import { useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";

export function ErrorPage({ error }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();

  useEffect(() => {
    console.error("A page crashed:", error);
  }, [error]);

  return (
    <div
      role="alert"
      className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center"
    >
      <h1 className="text-2xl font-semibold">{t("error.general")}</h1>
      <Button onClick={() => void router.invalidate()}>{t("common.retry")}</Button>
    </div>
  );
}
