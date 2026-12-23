import type { Page } from "@playwright/test";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getEmulatorFirestore } from "./firestoreTestClient";
import { AUTH_EMULATOR_HOST } from "./worker";

/** The one in playwright.config.ts. Firebase stores the user under its name. */
const API_KEY = "test-api-key";

type EventRole = "organiser" | "juror";
type AccessCodes = Record<`${EventRole}Code`, string>;

async function createAnonymousUser() {
  const response = await fetch(
    `http://${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    }
  );
  if (!response.ok) throw new Error(`Could not create a user: ${await response.text()}`);
  return (await response.json()) as {
    localId: string;
    idToken: string;
    refreshToken: string;
    expiresIn: string;
  };
}

/**
 * Puts the page in the state after a login, without going through the form:
 * a user, their entry in `members`, and what the app keeps in sessionStorage.
 * Playwright storage-state files do not preserve sessionStorage, so this
 * must run via addInitScript before the page loads.
 */
export async function seedAuthenticatedSession(
  page: Page,
  {
    eventId,
    juryId,
    role = juryId ? "juror" : "organiser",
  }: { eventId: string; juryId?: string | null; role?: EventRole }
) {
  const firestore = getEmulatorFirestore();
  const codesRef = doc(firestore, "events", eventId, "access", "codes");
  const user = await createAnonymousUser();

  let codes = (await getDoc(codesRef)).data() as AccessCodes | undefined;
  if (!codes) {
    codes = { organiserCode: "demoorganiser", jurorCode: "demojurorcode" };
    await setDoc(codesRef, codes);
  }
  await setDoc(doc(firestore, "events", eventId, "members", user.localId), {
    role,
    code: codes[`${role}Code`],
  });

  const session: Record<string, string> = {
    eventRoles: JSON.stringify({ [eventId]: role }),
    [`firebase:authUser:${API_KEY}:[DEFAULT]`]: JSON.stringify({
      uid: user.localId,
      emailVerified: false,
      isAnonymous: true,
      providerData: [],
      stsTokenManager: {
        accessToken: user.idToken,
        refreshToken: user.refreshToken,
        expirationTime: Date.now() + Number(user.expiresIn) * 1000,
      },
      apiKey: API_KEY,
      appName: "[DEFAULT]",
    }),
  };
  const juryStorageKey = `authenticatedJuryId:${eventId}`;
  if (juryId) session[juryStorageKey] = juryId;

  await page.addInitScript(
    ({ session, forget }) => {
      if (forget) sessionStorage.removeItem(forget);
      for (const [key, value] of Object.entries(session)) sessionStorage.setItem(key, value);
    },
    { session, forget: juryId === null ? juryStorageKey : null }
  );
}
