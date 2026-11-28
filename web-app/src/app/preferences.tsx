import { createContext, useContext, useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import { messages } from "./messages";
import type { Language, MessageKey } from "./messages";

type Theme = "light" | "dark";

interface Preferences {
  theme: Theme;
  setTheme: (value: Theme) => void;
  language: Language;
  setLanguage: (value: Language) => void;
  locale: string;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}

const PreferencesContext = createContext<Preferences | null>(null);
const storageKeys = { theme: "somai.theme", language: "somai.language" };
const locales = { es: "es-PE", en: "en-US" };

function readPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => readPreference(storageKeys.theme) === "dark" ? "dark" : "light");
  const [language, setLanguage] = useState<Language>(() => readPreference(storageKeys.language) === "en" ? "en" : "es");
  const locale = locales[language];

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = locale;
    document.title = messages[language].browserTitle;
    try {
      window.localStorage.setItem(storageKeys.theme, theme);
      window.localStorage.setItem(storageKeys.language, language);
    } catch {
      // Preferences still apply for the current page when storage is unavailable.
    }
  }, [theme, language, locale]);

  function t(key: MessageKey, values?: Record<string, string | number>) {
    const message = messages[language][key];
    return values ? message.replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token)) : message;
  }

  return (
    <PreferencesContext value={{ theme, setTheme, language, setLanguage, locale, t }}>
      {children}
    </PreferencesContext>
  );
}

export function usePreferences(): Preferences {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error("Preferences provider is missing");
  return preferences;
}
