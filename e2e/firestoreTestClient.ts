import { initializeApp, getApps, getApp } from "firebase/app";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { EMULATOR_HOST, PROJECT_ID } from "./worker";

export function getEmulatorFirestore() {
  const app = getApps().length
    ? getApp()
    : initializeApp({ apiKey: "test-api-key", projectId: PROJECT_ID });
  const firestore = getFirestore(app);

  const [host, portRaw] = EMULATOR_HOST.split(":");
  const port = Number(portRaw ?? "8080");

  // connectFirestoreEmulator throws when it is called twice for one instance.
  if (!connectedInstances.has(firestore)) {
    // The emulator lets "owner" past the rules.
    connectFirestoreEmulator(firestore, host, port, { mockUserToken: "owner" });
    connectedInstances.add(firestore);
  }

  return firestore;
}

const connectedInstances = new WeakSet<object>();
