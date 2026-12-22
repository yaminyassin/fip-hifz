import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
// The config editor's texts are not here: see src/locales/loadConfigEditorTranslations.ts.
import translationEN from "./locales/en/translation.json";
import translationPT from "./locales/pt/translation.json";

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
});

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: translationEN },
      pt: { translation: translationPT },
    },
    // Without this, a browser set to en-GB starts in "en-GB" rather than "en".
    supportedLngs: ["en", "pt"],
    fallbackLng: "en",
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
    },
    // React escapes already.
    interpolation: { escapeValue: false },
  });

export default i18n;
