import { useLayoutEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { themeContext, type ThemeMode } from "@/app/providers/theme-context";

const themeStorageKey = "instantproforms-theme";

function resolveInitialTheme(): ThemeMode {
  if (typeof window === "undefined") {
    return "light";
  }

  const storedTheme = window.localStorage.getItem(themeStorageKey);

  if (storedTheme === "light" || storedTheme === "dark") {
    return storedTheme;
  }

  return "light";
}

function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;

  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#212121" : "#e4f9f5");
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const [theme, setThemeState] = useState<ThemeMode>(() => resolveInitialTheme());

  const previous = useRef(theme);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const animate = previous.current !== theme && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    previous.current = theme;
    if (animate) root.classList.add("theme-changing");
    applyTheme(theme);
    window.localStorage.setItem(themeStorageKey, theme);
    if (!animate) return;
    const clear = () => root.classList.remove("theme-changing");
    const timer = window.setTimeout(clear, 300);
    return () => {
      window.clearTimeout(timer);
      clear();
    };
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme: setThemeState,
      toggleTheme: () => setThemeState((current) => (current === "light" ? "dark" : "light")),
    }),
    [theme],
  );

  return <themeContext.Provider value={value}>{children}</themeContext.Provider>;
}
