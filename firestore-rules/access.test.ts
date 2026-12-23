import { afterAll, beforeEach, describe, it } from "vite-plus/test";
import { assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import {
  EVENT_ID,
  HOME_EVENT_ID,
  JUROR_UID,
  JURY_ID,
  ORGANISER_UID,
  PARTICIPANT_ID,
  STRANGER_UID,
  clearData,
  codes,
  db,
  evaluationConfig,
  eventDoc,
  juryDoc,
  jurorDb,
  participantDoc,
  scoreDoc,
  seed,
  seedEvent,
  signedOutDb,
  strangerDb,
  teardownTestEnv,
} from "./harness";

afterAll(teardownTestEnv);
beforeEach(async () => {
  await clearData();
  await seedEvent();
});

const inEvent = (client: Firestore, ...path: string[]) => doc(client, "events", EVENT_ID, ...path);
const codesOf = (client: Firestore) => inEvent(client, "access", "codes");
const COLLECTIONS = [
  "participants",
  "participantPhotos",
  "jury",
  "evaluationScores",
  "juryEvaluationInputs",
];

describe("somebody without a code", () => {
  for (const [who, client] of [
    ["signed out", signedOutDb],
    ["signed in", strangerDb],
  ] as const) {
    it(`reads and writes nothing about the people in an event (${who})`, async () => {
      const d = await client();
      for (const name of COLLECTIONS) {
        await assertFails(getDocs(collection(d, "events", EVENT_ID, name)));
      }
      await assertFails(getDoc(inEvent(d, "participants", PARTICIPANT_ID)));
      await assertFails(getDoc(codesOf(d)));
      await assertFails(getDoc(inEvent(d, "members", ORGANISER_UID)));
      await assertFails(updateDoc(inEvent(d, "participants", PARTICIPANT_ID), { isActive: false }));
      await assertFails(deleteDoc(inEvent(d, "participants", PARTICIPANT_ID)));
      await assertFails(setDoc(inEvent(d, "evaluationScores", "s"), scoreDoc));
      await assertFails(updateDoc(doc(d, "events", EVENT_ID), { name: "Mine" }));
      await assertFails(setDoc(inEvent(d, "app_config", "evaluation"), evaluationConfig));
    });
  }

  it("reads no code that an older version left behind", async () => {
    await seed((d) => setDoc(inEvent(d, "app_config", "auth_settings"), { eventPassword: "old" }));
    for (const client of [signedOutDb, strangerDb, jurorDb]) {
      await assertFails(getDoc(inEvent(await client(), "app_config", "auth_settings")));
    }
  });
});

describe("entering a code", () => {
  const enter = async (uid: string, member: Record<string, unknown>) =>
    setDoc(inEvent(await strangerDb(), "members", uid), member);

  it("gives the role that the code belongs to", async () => {
    await assertSucceeds(enter(STRANGER_UID, { role: "juror", code: codes.jurorCode }));
    await assertSucceeds(getDocs(collection(await strangerDb(), "events", EVENT_ID, "jury")));
    await assertSucceeds(enter(STRANGER_UID, { role: "organiser", code: codes.organiserCode }));
    await assertSucceeds(getDoc(codesOf(await strangerDb())));
  });

  it("refuses a wrong code, a role it does not belong to, and other people's entries", async () => {
    await assertFails(enter(STRANGER_UID, { role: "juror", code: "guess" }));
    await assertFails(enter(STRANGER_UID, { role: "organiser", code: codes.jurorCode }));
    await assertFails(enter(STRANGER_UID, { role: "admin", code: codes.organiserCode }));
    await assertFails(enter(STRANGER_UID, { role: "organiser" }));
    await assertFails(enter("somebody-else", { role: "juror", code: codes.jurorCode }));
  });

  it("does not open an event that has no codes", async () => {
    const d = await strangerDb();
    await assertFails(
      setDoc(doc(d, "events", "no-codes", "members", STRANGER_UID), { role: "organiser" })
    );
  });

  it("opens no other event", async () => {
    await seed((d) => setDoc(doc(d, "events", "other", "access", "codes"), {
      organiserCode: "anotherorganiser",
      jurorCode: "anotherjuror",
    }));
    await assertFails(getDocs(collection(await db(), "events", "other", "participants")));
    await assertFails(updateDoc(doc(await db(), "events", "other"), { name: "Mine" }));
  });
});

describe("a juror", () => {
  it("reads what the jury page shows and saves marks", async () => {
    const d = await jurorDb();
    for (const name of COLLECTIONS) {
      await assertSucceeds(getDocs(collection(d, "events", EVENT_ID, name)));
    }
    await assertSucceeds(updateDoc(inEvent(d, "jury", JURY_ID), {
      currentQuestion: 2,
      hasFinishedEvaluating: true,
      isActive: true,
    }));
    const batch = writeBatch(d);
    batch.set(inEvent(d, "evaluationScores", "s"), scoreDoc);
    batch.update(inEvent(d, "participants", PARTICIPANT_ID), { evaluationStarted: true });
    await assertSucceeds(batch.commit());
  });

  it("does nothing that belongs to an organiser", async () => {
    const d = await jurorDb();
    await seed((all) => setDoc(inEvent(all, "evaluationScores", "s"), scoreDoc));
    const participant = inEvent(d, "participants", PARTICIPANT_ID);
    await assertFails(updateDoc(participant, { isActive: false }));
    await assertFails(updateDoc(participant, { assignedQuestions: [1, 2] }));
    await assertFails(updateDoc(participant, { evaluationStarted: true, isDone: true }));
    await assertFails(deleteDoc(participant));
    await assertFails(setDoc(inEvent(d, "participants", "new"), participantDoc));
    await assertFails(setDoc(inEvent(d, "participantPhotos", PARTICIPANT_ID), { photo: "AAAA" }));
    await assertFails(setDoc(inEvent(d, "jury", "new"), juryDoc));
    await assertFails(updateDoc(inEvent(d, "jury", JURY_ID), { name: "Somebody else" }));
    await assertFails(deleteDoc(inEvent(d, "jury", JURY_ID)));
    await assertFails(deleteDoc(inEvent(d, "evaluationScores", "s")));
    await assertFails(setDoc(inEvent(d, "app_config", "evaluation"), evaluationConfig));
    await assertFails(
      setDoc(inEvent(d, "app_config", "previous_questions"), { previous_questions: [1] })
    );
    await assertFails(updateDoc(doc(d, "events", EVENT_ID), { configLocked: true }));
    await assertFails(getDoc(codesOf(d)));
    await assertFails(setDoc(codesOf(d), { ...codes, organiserCode: "takenoverbyme" }));
  });
});

describe("replacing a code", () => {
  it("shuts out everybody who used the old one", async () => {
    await assertSucceeds(setDoc(codesOf(await db()), { ...codes, jurorCode: "brandnewcode" }));
    const juror = await jurorDb();
    await assertFails(getDoc(inEvent(juror, "participants", PARTICIPANT_ID)));
    await assertFails(setDoc(inEvent(juror, "evaluationScores", "s"), scoreDoc));
    await assertFails(
      setDoc(inEvent(juror, "members", JUROR_UID), { role: "juror", code: codes.jurorCode })
    );
    await assertSucceeds(getDoc(inEvent(await db(), "participants", PARTICIPANT_ID)));
  });

  it("keeps the organiser in who replaces their own", async () => {
    const d = await db();
    const batch = writeBatch(d);
    batch.set(codesOf(d), { ...codes, organiserCode: "brandnewcode" });
    batch.set(inEvent(d, "members", ORGANISER_UID), { role: "organiser", code: "brandnewcode" });
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDoc(codesOf(d)));
  });

  it("refuses short codes, equal codes, and deleting them", async () => {
    const ref = codesOf(await db());
    await assertFails(setDoc(ref, { ...codes, jurorCode: "short" }));
    await assertFails(setDoc(ref, { ...codes, jurorCode: codes.organiserCode }));
    await assertFails(setDoc(ref, { organiserCode: codes.organiserCode }));
    await assertFails(deleteDoc(ref));
  });
});

describe("creating an event", () => {
  const newEvent = { name: "New", status: "active" };

  it("is refused to jurors, strangers, and without naming an event of one's own", async () => {
    for (const client of [jurorDb, strangerDb]) {
      await assertFails(
        setDoc(doc(await client(), "events", "new"), { ...newEvent, createdFrom: EVENT_ID })
      );
    }
    const d = await db();
    await assertFails(setDoc(doc(d, "events", "new"), newEvent));
    await assertFails(setDoc(doc(d, "events", "new"), { ...newEvent, createdFrom: "other" }));
    await assertSucceeds(
      setDoc(doc(d, "events", "new"), { ...newEvent, createdFrom: HOME_EVENT_ID })
    );
  });

  it("does not let an organiser of one event take over another that has no codes", async () => {
    await seed((d) => setDoc(doc(d, "events", "old"), { ...eventDoc, createdFrom: EVENT_ID }));
    const d = await db();
    await assertFails(setDoc(doc(d, "events", "old", "access", "codes"), codes));
    await assertFails(setDoc(doc(d, "events", "not-there-yet", "access", "codes"), codes));
    await assertFails(
      setDoc(doc(d, "events", "not-there-yet", "app_config", "evaluation"), evaluationConfig)
    );
  });
});
