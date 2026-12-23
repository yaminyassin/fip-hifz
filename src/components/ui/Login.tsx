import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { normaliseAccessCode } from "@/lib/accessCode";
import { describeError } from "@/lib/describeError";
import { WrongCodeError } from "@/services/eventAccess";
import { formatEventName } from "@/lib/formatEventName";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/shadcn/card";
import { Button } from "@/components/shadcn/button";
import { Input } from "@/components/shadcn/input";
import { Label } from "@/components/shadcn/label";

export function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const { event: eventId } = useSearch({ from: "/login" });

  const [password, setPassword] = useState("");

  const loginMutation = useMutation({
    mutationFn: async (event: string) => {
      await login(event, normaliseAccessCode(password));
      return event;
    },
    retry: false,
    onSuccess: (event) => void navigate({ to: "/", search: { event } }),
    onError: (error) => console.error("Event login failed:", error),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (eventId) loginMutation.mutate(eventId);
  };

  const error = !eventId
    ? t("login.noEvent")
    : loginMutation.isError
      ? loginMutation.error instanceof WrongCodeError
        ? t("login.error")
        : t("login.failed", { reason: describeError(loginMutation.error, t) })
      : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-linear-to-b from-background to-muted p-4">
      <Card className="w-full max-w-md p-6 space-y-6 bg-card/80 backdrop-blur-xs">
        <CardHeader className="p-0 text-center">
          <CardTitle className="text-2xl font-bold">
            {eventId
              ? t("login.accessEvent", { event: formatEventName(eventId) })
              : t("login.title")}
          </CardTitle>
          <CardDescription>
            {eventId
              ? t("login.enterCodeFor", { event: eventId })
              : t("login.subtitle")}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="*:not-first:mt-2">
              <Label htmlFor="password">{t("login.accessCode")}</Label>
              <Input
                id="password"
                type="password"
                placeholder="• • • • • • •"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <p className="text-xs text-gray-400 text-center">
                {t("login.contactAdmin")}
              </p>
            </div>
            {error && (
              <p className="text-sm text-red-500 text-center">{error}</p>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={loginMutation.isPending || !eventId}
            >
              {loginMutation.isPending ? t("login.loggingIn") : t("login.button")}
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link to="/">← {t("login.back")}</Link>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
