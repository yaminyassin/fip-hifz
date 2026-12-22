import { initializeApp, getApps, getApp } from "firebase/app";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { EMULATOR_HOST, PROJECT_ID } from "./worker";

/**
 * A client on the emulator, for tests that change data the way another device
 * would.
 */
export function getEmulatorFirestore() {
  const app = getApps().length
    ? getApp()
    : initializeApp({ apiKey: "test-api-key", projectId: PROJECT_ID });
  const firestore = getFirestore(app);

  const [host, portRaw] = EMULATOR_HOST.split(":");
  const port = Number(portRaw ?? "8080");

  // connectFirestoreEmulator throws when it is called twice for one instance.
  if (!connectedInstances.has(firestore)) {
    connectFirestoreEmulator(firestore, host, port);
    connectedInstances.add(firestore);
  }

  return firestore;
}

const connectedInstances = new WeakSet<object>();
