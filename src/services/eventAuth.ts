import { doc, getDoc, setDoc } from "firebase/firestore";
import { firestore } from "@/lib/firebase";

export async function verifyEventPassword(eventId: string, password: string): Promise<void> {
  const settingsRef = doc(firestore, "events", eventId, "app_config", "auth_settings");
  const settings = await getDoc(settingsRef);

  let eventPassword: unknown = settings.data()?.eventPassword;
  if (!settings.exists()) {
    const event = await getDoc(doc(firestore, "events", eventId));
    if (!event.exists()) throw new Error(`There is no event ${JSON.stringify(eventId)}`);

    eventPassword = `${eventId}-admin`;
    await setDoc(settingsRef, { eventPassword, createdAt: new Date() });
  }

  if (password !== eventPassword) throw new Error("Wrong password");
}
