import i18n from "@/i18n";
import configEditorEN from "./en/configEditor.json";
import configEditorPT from "./pt/configEditor.json";

let registered = false;

export function registerConfigEditorTranslations(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("en", "translation", configEditorEN, true, true);
  i18n.addResourceBundle("pt", "translation", configEditorPT, true, true);
}
