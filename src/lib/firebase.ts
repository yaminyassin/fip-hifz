import { initializeApp } from "firebase/app";
import { browserSessionPersistence, connectAuthEmulator, initializeAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const app = initializeApp(firebaseConfig);

/**
 * Each tab is a user of its own, like the login in `eventIdentity.ts`: two tabs
 * can hold different roles, and closing one ends its access. Created before
 * Firestore, which then waits for the stored user before its first request.
 */
export const auth = initializeAuth(app, { persistence: browserSessionPersistence });

export const firestore = getFirestore(app);

const useEmulator = import.meta.env.VITE_USE_FIRESTORE_EMULATOR === "true";

if (useEmulator) {
  const host = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST ?? "127.0.0.1";
  const port = Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT ?? "8080");

  const authPort = import.meta.env.VITE_AUTH_EMULATOR_PORT ?? "9099";

  connectFirestoreEmulator(firestore, host, port);
  connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
} else if (import.meta.env.PROD && firebaseConfig.measurementId && typeof window !== "undefined") {
  const initAnalytics = () => {
    void import("firebase/analytics").then(({ getAnalytics }) => {
      getAnalytics(app);
    });
  };
  const schedule = () => {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(initAnalytics, { timeout: 5000 });
    } else {
      setTimeout(initAnalytics, 3000);
    }
  };
  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
  }
}
