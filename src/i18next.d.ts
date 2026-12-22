import type configEditor from "./locales/en/configEditor.json";
import type translation from "./locales/en/translation.json";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof translation & typeof configEditor };
  }
}
