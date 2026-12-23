import { useTranslation } from "react-i18next";
import { PreferenceSwitch } from "@/components/ui/PreferenceSwitch";

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  const language = (i18n.resolvedLanguage ?? i18n.language).startsWith("en") ? "en" : "es";

  return (
    <PreferenceSwitch label={t("components.languageSwitcher.label")} value={language}
      onChange={code => void i18n.changeLanguage(code)}
      options={[
        { value: "es", label: t("components.languageSwitcher.spanish"), content: "ES" },
        { value: "en", label: t("components.languageSwitcher.english"), content: "EN" },
      ]} />
  );
}
