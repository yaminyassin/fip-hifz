import { useTranslation } from 'react-i18next';
import { Button } from '@/components/shadcn/button';

export const LanguageSwitcher = () => {
  const { i18n, t } = useTranslation();

  const language = i18n.resolvedLanguage ?? 'en';

  const toggleLanguage = () => {
    void i18n.changeLanguage(language === 'en' ? 'pt' : 'en');
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={toggleLanguage}
      className="flex items-center gap-2"
    >
      {t('menu.language')}: {language.toUpperCase()}
    </Button>
  );
}; 