import { useTranslation } from "react-i18next";
import { useTheme } from "@/app/providers/useTheme";
import { PreferenceSwitch } from "@/components/ui/PreferenceSwitch";

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="4" />
      <path strokeLinecap="round" d="M12 2.75v2.5M12 18.75v2.5M21.25 12h-2.5M5.25 12h-2.5M18.54 5.46l-1.77 1.77M7.23 16.77l-1.77 1.77M18.54 18.54l-1.77-1.77M7.23 7.23L5.46 5.46" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M20.2 15.6A8.75 8.75 0 0 1 8.4 3.8a9 9 0 1 0 11.8 11.8Z"
      />
    </svg>
  );
}

export function ThemeSwitcher() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();

  return (
    <PreferenceSwitch label={t("components.themeSwitcher.label")} value={theme} onChange={setTheme}
      options={[
        { value: "light", label: t("components.themeSwitcher.light"), content: <SunIcon /> },
        { value: "dark", label: t("components.themeSwitcher.dark"), content: <MoonIcon /> },
      ]} />
  );
}
