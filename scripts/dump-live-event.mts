#!/usr/bin/env vpx
/**
 * Prints an event with its participants and jury. Reads only.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=key.json \
 *     npm run dump-live-event -- --project fip-hifz --event <id>
 *
 * With FIRESTORE_EMULATOR_HOST set it reads the emulator.
 */
import { parseArgs } from "node:util";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const { values: args } = parseArgs({
  options: { project: { type: "string" }, event: { type: "string" } },
});
if (!args.project || !args.event) throw new Error("--project and --event are required");

initializeApp(
  process.env.FIRESTORE_EMULATOR_HOST
    ? { projectId: args.project }
    : { credential: applicationDefault(), projectId: args.project }
);
const db = getFirestore();
const eventRef = db.doc(`events/${args.event}`);

const events = await db.collection("events").get();
console.log("EVENTS:", events.docs.map((d) => d.id));

const event = await eventRef.get();
console.log("\nEVENT DOC:", JSON.stringify(event.data(), null, 2));

const cfg = await eventRef.collection("app_config").doc("evaluation").get();
console.log("\nCONFIG EXISTS:", cfg.exists);
if (cfg.exists) console.log(JSON.stringify(cfg.data(), null, 2));

const participants = await eventRef.collection("participants").get();
console.log(`\nPARTICIPANTS (${participants.size}):`);
for (const p of participants.docs) {
  const d = p.data();
  console.log(` - ${p.id} | ${d.name} | cat=${d.category} | sched=${d.scheduled} | q=${JSON.stringify(d.assignedQuestions)}`);
}

const jury = await eventRef.collection("jury").get();
console.log(`\nJURY (${jury.size}):`, jury.docs.map((d) => `${d.id}:${d.data().name}`));

for (const c of ["evaluationScores", "juryEvaluationInputs"]) {
  const count = await eventRef.collection(c).count().get();
  console.log(`${c}: ${count.data().count} docs`);
}
