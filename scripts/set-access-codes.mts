#!/usr/bin/env vpx
/**
 * Gives events their organiser and juror code, for events that were created
 * without them or whose codes have been lost.
 *
 * Before December 2026 there was one code, in `app_config/auth_settings`, readable by
 * anyone. firestore.rules no longer give access to that document; remove it with
 * --remove-old once the new rules and app are online.
 *
 * Dry-run by default. The output contains the codes: keep it private.
 *
 *   # emulator
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8082 npm run access-codes -- --project demo-fip-hifz
 *   # real project
 *   GOOGLE_APPLICATION_CREDENTIALS=key.json npm run access-codes -- --project fip-hifz [--apply]
 *
 *   --event <id>   restrict to one event
 *   --replace      also replace codes that exist; everybody has to log in again
 *   --remove-old   delete `app_config/auth_settings`
 */
import { parseArgs } from "node:util";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { formatAccessCode, generateAccessCode } from "../src/lib/accessCode";

const { values: args } = parseArgs({
  options: {
    project: { type: "string" },
    event: { type: "string" },
    replace: { type: "boolean", default: false },
    "remove-old": { type: "boolean", default: false },
    apply: { type: "boolean", default: false },
  },
});
if (!args.project) throw new Error("--project is required");

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
initializeApp(
  emulator
    ? { projectId: args.project }
    : { credential: applicationDefault(), projectId: args.project }
);
const db = getFirestore();

console.log(`Access codes on "${args.project}" (${emulator ? `emulator @ ${emulator}` : "REAL PROJECT"})`);
console.log(args.apply ? "MODE: apply (writes)\n" : "MODE: dry run (no writes)\n");

const events = args.event
  ? [await db.doc(`events/${args.event}`).get()]
  : (await db.collection("events").get()).docs;

for (const event of events) {
  if (!event.exists) throw new Error(`There is no event ${JSON.stringify(event.id)}`);

  const codesRef = event.ref.collection("access").doc("codes");
  const oldRef = event.ref.collection("app_config").doc("auth_settings");
  const [codes, old] = await db.getAll(codesRef, oldRef);

  if (codes.exists && !args.replace) {
    console.log(`${event.id}: already has codes`);
  } else if (!args.apply) {
    console.log(`${event.id}: would ${codes.exists ? "replace its" : "get new"} codes`);
  } else {
    const next = { organiserCode: generateAccessCode(), jurorCode: generateAccessCode() };
    await codesRef.set(next);
    console.log(`${event.id}:`);
    console.log(`  organiser  ${formatAccessCode(next.organiserCode)}`);
    console.log(`  juror      ${formatAccessCode(next.jurorCode)}`);
  }

  if (args["remove-old"] && old.exists) {
    if (args.apply) await oldRef.delete();
    console.log(`  ${args.apply ? "removed" : "would remove"} the old readable code`);
  }
}
