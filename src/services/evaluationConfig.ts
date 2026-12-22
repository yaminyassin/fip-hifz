import { doc, getDoc, onSnapshot, type DocumentData, type FirestoreError } from "firebase/firestore";
import { loadEvaluationConfig, type LoadEvaluationConfigResult } from "@/evaluation/eventDescriptor";
import { firestore } from "@/lib/firebase";

interface EvaluationConfigObserver {
  /** The event's config, now and every time new rules are published. */
  onResult: (result: LoadEvaluationConfigResult) => void;
  /** Whether what Firestore delivers is up to date with the server. */
  onConnectionChange: (isConnected: boolean) => void;
}

const isOffline = (error: unknown) => (error as Partial<FirestoreError>).code === "unavailable";

/**
 * The event document says which config is published, so that is what is
 * listened to; the config itself is read once per version. The previous one
 * stands until a new one has been read and validated.
 */
export function subscribeToEvaluationConfig(
  eventId: string,
  { onResult, onConnectionChange }: EvaluationConfigObserver
): () => void {
  let isStopped = false;
  // The descriptor whose config is loaded, or being loaded.
  let requested: string | undefined;

  // Fetched ahead, at the same time as the event document. It is only used when
  // its hash is the published one.
  const expectedConfigPath = `events/${eventId}/app_config/evaluation`;
  let prefetchedConfig: Promise<DocumentData | undefined> | null = getDoc(
    doc(firestore, expectedConfigPath)
  ).then(
    (snapshot) => snapshot?.data(),
    () => undefined
  );

  const load = async (event: DocumentData | undefined) => {
    const descriptor = event ? JSON.stringify(event.evaluation ?? null) : "no such event";
    if (descriptor === requested) return;
    requested = descriptor;

    const prefetch = prefetchedConfig;
    prefetchedConfig = null;
    const expectedHash =
      event && typeof event.evaluation === "object" && event.evaluation !== null
        ? (event.evaluation as Record<string, unknown>).contentHash
        : undefined;

    const result = await loadEvaluationConfig(eventId, {
      getEventDocument: async () => event,
      getConfigDocument: async (configPath) => {
        if (prefetch && configPath === expectedConfigPath) {
          const prefetched = await prefetch;
          if (
            prefetched !== undefined &&
            typeof expectedHash === "string" &&
            prefetched.contentHash === expectedHash
          ) {
            return prefetched;
          }
        }
        const config = await getDoc(doc(firestore, configPath)).catch((error: unknown) => {
          if (isOffline(error)) throw error;
          // Anything else, like a refused read, is the same as a missing config.
          return undefined;
        });
        return config?.data();
      },
    }).catch((error: unknown): LoadEvaluationConfigResult | null =>
      isOffline(error)
        ? null
        : {
            status: "failClosed",
            reason: error instanceof Error ? error.message : "Unknown evaluation config load error",
          }
    );

    if (isStopped || requested !== descriptor) return;
    if (result) {
      onResult(result);
    } else {
      // The connection was lost half-way. That says nothing about the config, so
      // it is read again when the server is back.
      requested = undefined;
    }
  };

  const unsubscribe = onSnapshot(
    doc(firestore, "events", eventId),
    { includeMetadataChanges: true },
    (event) => {
      onConnectionChange(!event.metadata.fromCache);
      // From memory, "no such event" only means that it was never loaded.
      if (event.exists() || !event.metadata.fromCache) void load(event.data());
    },
    (error) => onResult({ status: "failClosed", reason: error.message })
  );

  return () => {
    isStopped = true;
    unsubscribe();
  };
}
