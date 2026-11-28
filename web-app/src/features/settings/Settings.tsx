import { usePreferences } from "../../app/preferences";

export function Settings() {
  const { language, setLanguage, theme, setTheme, t } = usePreferences();

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">{t("settings")}</h1>
      <div className="panel grid gap-5 sm:grid-cols-2">
        <div className="field">
          <label htmlFor="settings-theme">{t("theme")}</label>
          <select
            id="settings-theme"
            value={theme}
            onChange={(event) => setTheme(event.currentTarget.value === "dark" ? "dark" : "light")}
          >
            <option value="light">{t("light")}</option>
            <option value="dark">{t("dark")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="settings-language">{t("language")}</label>
          <select
            id="settings-language"
            value={language}
            onChange={(event) => setLanguage(event.currentTarget.value === "en" ? "en" : "es")}
          >
            <option lang="es" value="es">Español</option>
            <option lang="en" value="en">English</option>
          </select>
        </div>
      </div>
    </div>
  );
}
