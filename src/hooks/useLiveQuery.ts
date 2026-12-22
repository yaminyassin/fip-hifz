import { useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { useEvent } from "@/contexts/EventContext";
import { liveQueries, type ListenerErrors } from "./liveQueries";

export function useLiveQuery<T>(options: UseQueryOptions<T>) {
  const { currentEvent } = useEvent();
  const listenerError = useListenerError();
  const { data, isPending } = useQuery(options);

  return {
    data,
    isLoading: isPending && currentEvent !== null && listenerError === null,
  };
}

function withError(
  errors: ListenerErrors,
  listener: string,
  message: string | null
): ListenerErrors {
  if ((errors[listener] ?? null) === message) return errors;
  const { [listener]: _replaced, ...others } = errors;
  return message === null ? others : { ...others, [listener]: message };
}

export function useReportListenerError() {
  const queryClient = useQueryClient();

  return (eventId: string, listener: string, message: string | null) => {
    queryClient.setQueryData(liveQueries.listenerErrors(eventId).queryKey, (errors = {}) =>
      withError(errors, listener, message)
    );
  };
}

/**
 * The error of a listener of this event that died, or null. What is on screen
 * is then frozen until a reload.
 *
 * Errors are kept per listener: a healthy one must not clear another's.
 */
export function useListenerError(): string | null {
  const { currentEvent } = useEvent();
  const { data } = useQuery(liveQueries.listenerErrors(currentEvent));
  return Object.values(data ?? {}).at(0) ?? null;
}
