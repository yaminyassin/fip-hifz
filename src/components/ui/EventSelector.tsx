import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/shadcn/select';
import { Card } from '@/components/shadcn/card';
import { Plus, Calendar, Users } from 'lucide-react';
import { countParticipants, listEvents } from '@/services/events';
import { LazyBoundary } from '@/components/ui/LazyBoundary';
import { createLazyChunk, scheduleIdlePreload } from '@/lib/lazyChunk';

const createEventWizardChunk = createLazyChunk(() =>
  import('@/components/config-editor/CreateEventWizard').then((m) => ({
    default: m.CreateEventWizard,
  }))
);

function ParticipantCount({ eventId }: { eventId: string }) {
  const { data } = useQuery({
    queryKey: ['participantCount', eventId],
    queryFn: () => countParticipants(eventId),
    refetchOnMount: 'always',
  });
  if (data === undefined) return null;

  return (
    <div className="flex items-center gap-1 text-xs text-gray-500 ml-4">
      <Users className="h-3 w-3" />
      {data}
    </div>
  );
}

interface EventSelectorProps {
  showAddEvent?: boolean;
}

export function EventSelector({ showAddEvent = false }: EventSelectorProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const eventSelectId = useId();
  const [showCreateForm, setShowCreateForm] = useState(false);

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
                    onCreated={openEventLogin}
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
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      <span>{event.name}</span>
                    </div>
                    <ParticipantCount eventId={event.id} />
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
