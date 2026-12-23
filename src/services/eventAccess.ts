import { signInAnonymously } from "firebase/auth";
import { doc, getDocFromServer, runTransaction, type FirestoreError } from "firebase/firestore";
import { generateAccessCode } from "@/lib/accessCode";
import { auth, firestore } from "@/lib/firebase";

export type EventRole = "organiser" | "juror";

export interface AccessCodes {
  organiserCode: string;
  jurorCode: string;
}

export class WrongCodeError extends Error {}

export const accessCodesPath = (eventId: string) => `events/${eventId}/access/codes`;

const memberRef = (eventId: string, uid: string) =>
  doc(firestore, "events", eventId, "members", uid);

const isRefused = (error: unknown) =>
  (error as Partial<FirestoreError>).code === "permission-denied";

/**
 * The browser cannot read the codes. It stores the one it was given, and
 * firestore.rules refuses that when it is not the code of that role.
 */
export async function joinEvent(eventId: string, code: string): Promise<EventRole> {
  // Returns the user this tab already has, if any.
  const { user } = await signInAnonymously(auth);

  for (const role of ["juror", "organiser"] as const) {
    try {
      // Not `setDoc`: without a connection that waits instead of failing.
      await runTransaction(firestore, async (transaction) => {
        transaction.set(memberRef(eventId, user.uid), { role, code });
      });
      return role;
    } catch (error) {
      if (!isRefused(error)) throw error;
    }
  }
  throw new WrongCodeError();
}

export async function loadAccessCodes(eventId: string): Promise<AccessCodes> {
  const codes = await getDocFromServer(doc(firestore, accessCodesPath(eventId)));
  return codes.data() as AccessCodes;
}

/** Everybody who used the old code is shut out, except whoever replaces it. */
export async function replaceAccessCode(eventId: string, role: EventRole): Promise<AccessCodes> {
  const { currentUser } = auth;
  if (!currentUser) throw new Error("Not logged in");
  const codesRef = doc(firestore, accessCodesPath(eventId));
  const code = generateAccessCode();

  return runTransaction(firestore, async (transaction) => {
    const current = (await transaction.get(codesRef)).data() as AccessCodes;
    const codes = { ...current, [`${role}Code`]: code };
    transaction.set(codesRef, codes);
    if (role === "organiser") {
      transaction.set(memberRef(eventId, currentUser.uid), { role, code });
    }
    return codes;
  });
}
