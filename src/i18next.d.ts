import type configEditor from "./locales/en/configEditor.json";
import type translation from "./locales/en/translation.json";

declare module "i18next" {
  interface CustomTypeOptions {
    // The config editor's texts are merged in when it opens, see
    // src/locales/loadConfigEditorTranslations.ts.
    resources: { translation: typeof translation & typeof configEditor };
  }
}
