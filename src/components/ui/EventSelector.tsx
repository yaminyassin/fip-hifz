import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/shadcn/select';
import { Card } from '@/components/shadcn/card';
import { Plus, Calendar } from 'lucide-react';
import { AccessCodeList } from '@/components/ui/AccessCodes';
import type { AccessCodes } from '@/services/eventAccess';
import { listEvents } from '@/services/events';
import { LazyBoundary } from '@/components/ui/LazyBoundary';
import { createLazyChunk, scheduleIdlePreload } from '@/lib/lazyChunk';

const createEventWizardChunk = createLazyChunk(() =>
  import('@/components/config-editor/CreateEventWizard').then((m) => ({
    default: m.CreateEventWizard,
  }))
);

interface EventSelectorProps {
  showAddEvent?: boolean;
}

export function EventSelector({ showAddEvent = false }: EventSelectorProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const eventSelectId = useId();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [created, setCreated] = useState<{ eventId: string; codes: AccessCodes } | null>(null);

  const openEventLogin = (eventId: string) =>
    void navigate({ to: '/login', search: { event: eventId }, reloadDocument: true });

  useEffect(() => {
    if (!showAddEvent) return;
    return scheduleIdlePreload([createEventWizardChunk]);
  }, [showAddEvent]);

  const {
    data: availableEvents = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['events'],
    queryFn: listEvents,
    refetchOnMount: 'always',
  });

  // Shown before anything else: without these codes nobody can open the event.
  if (created) {
    return (
      <Card className="p-6 space-y-4">
        <h2 className="text-lg font-semibold">{t("accessCodes.createdTitle")}</h2>
        <p className="text-sm text-gray-600">{t("accessCodes.createdHint")}</p>
        <AccessCodeList codes={created.codes} />
        <Button onClick={() => openEventLogin(created.eventId)}>
          {t("accessCodes.openEvent")}
        </Button>
      </Card>
    );
  }

  if (isPending) {
    return (
      <Card className="p-4">
        <div className="text-center">
          <p className="text-gray-600">{t("eventSelector.loading")}</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-lg font-semibold">{t("eventSelector.title")}</h2>
            <p className="text-sm text-gray-600">
              {t("eventSelector.description")}
            </p>
          </div>
          {showAddEvent && (
            <Button
              variant="outline" 
              size="sm"
              onMouseEnter={() => createEventWizardChunk.preload()}
              onFocus={() => createEventWizardChunk.preload()}
              onClick={() => setShowCreateForm(!showCreateForm)}
            >
              <Plus className="h-4 w-4 mr-2" />
              {t("eventSelector.new")}
            </Button>
          )}
        </div>

        {showCreateForm && showAddEvent && (
          <div className="border rounded-lg p-4">
            <LazyBoundary
              resetKey="create-event-wizard"
              onRetry={() => createEventWizardChunk.reset()}
              loadingFallback={
                <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
              }
              render={() => {
                const Wizard = createEventWizardChunk.Component;
                return (
                  <Wizard
                    onCreated={(eventId, codes) => setCreated({ eventId, codes })}
                    onCancel={() => setShowCreateForm(false)}
                  />
                );
              }}
            />
          </div>
        )}

        {isError && (
          <div role="alert" className="flex items-center justify-between gap-4 text-sm text-red-600">
            {t("eventSelector.loadFailed")}
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              {t("jury.actions.retryLoad")}
            </Button>
          </div>
        )}

        <div className="*:not-first:mt-3">
          <label htmlFor={eventSelectId} className="text-sm font-medium">{t("eventSelector.available")}</label>
          <Select onValueChange={openEventLogin}>
            <SelectTrigger id={eventSelectId}>
              <SelectValue placeholder={t("eventSelector.placeholder")} />
            </SelectTrigger>
            <SelectContent>
              {availableEvents.map((event) => (
                <SelectItem key={event.id} value={event.id}>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    <span>{event.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="pt-3 border-t">
          <p className="text-sm text-gray-600">
            💡 {t("eventSelector.hint")}
          </p>
        </div>
      </div>
    </Card>
  );
}
