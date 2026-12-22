import {
  onSnapshot,
  type DocumentReference,
  type DocumentSnapshot,
  type FirestoreError,
  type Query,
  type QuerySnapshot,
} from "firebase/firestore";

export type Snapshot = QuerySnapshot | DocumentSnapshot;

/**
 * `onSnapshot`, without the snapshots that say nothing.
 *
 * With no connection, Firestore reports what it has in memory. For a page that
 * was just opened that is an empty result, which must not be taken for "there
 * are no participants": nothing is delivered until there is something to show
 * or the server has answered.
 */
export function listen<T extends Snapshot>(
  target: Query | DocumentReference,
  onData: (snapshot: T) => void,
  onError: (error: FirestoreError) => void
): () => void {
  let hasDelivered = false;

  return onSnapshot(
    // Queries and document references take different overloads, but the call is
    // the same.
    target as Query,
    // Without this there is no word of the server confirming an empty result.
    { includeMetadataChanges: true },
    (snapshot: Snapshot) => {
      if (!hasDelivered) {
        const isEmpty = "docs" in snapshot ? snapshot.empty : !snapshot.exists();
        if (isEmpty && snapshot.metadata.fromCache) return;
        hasDelivered = true;
      } else if ("docs" in snapshot && snapshot.docChanges().length === 0) {
        return; // Only the metadata changed.
      }
      onData(snapshot as T);
    },
    onError
  );
}
