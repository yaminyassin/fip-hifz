import { initializeApp } from "firebase/app";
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
export const firestore = getFirestore(app);

const useEmulator = import.meta.env.VITE_USE_FIRESTORE_EMULATOR === "true";

if (useEmulator) {
  const host = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST ?? "127.0.0.1";
  const port = Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT ?? "8080");

  connectFirestoreEmulator(firestore, host, port);
} else if (import.meta.env.PROD && firebaseConfig.measurementId && typeof window !== "undefined") {
  // Load Analytics after initial render so it stays out of the entry bundle
  // and does not issue external requests before the page is interactive.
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
