import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AgentChat } from "../features/chat/AgentChat";
import { Contacts } from "../features/contacts/Contacts";
import { Dashboard } from "../features/dashboard/Dashboard";
import { InspectionWorkspace } from "../features/inspections/InspectionWorkspace";
import { Profile } from "../features/profile/Profile";
import type { UserProfile } from "../features/profile/types";
import { Settings } from "../features/settings/Settings";
import { AppLayout, Brand } from "../layouts/AppLayout";
import type { Page } from "../layouts/AppLayout";
import { ApiError, errorMessage, request } from "../services/api";
import { usePreferences } from "./preferences";

export function App() {
  const { t } = usePreferences();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState<Page>("home");

  useEffect(() => {
    const controller = new AbortController();
    request<UserProfile>("/auth/me", { signal: controller.signal })
      .then((profile) => {
        if (!controller.signal.aborted) setUser(profile);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !(error instanceof ApiError && error.status === 401)) {
          setError(errorMessage(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credentials = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const session = await request<UserProfile>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: credentials.get("email"),
          password: credentials.get("password"),
        }),
      });
      setUser(session);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await request<void>("/auth/logout", { method: "POST" });
      setUser(null);
      setPage("home");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function navigate(nextPage: Page) {
    setPage(nextPage);
    window.scrollTo(0, 0);
  }

  if (user) {
    return (
      <AppLayout user={user} page={page} signOutBusy={busy} onSignOut={signOut} onNavigate={navigate}>
        {error && <p className="error-message" role="alert">{error}</p>}
        {page === "home" && (
          <Dashboard firstName={user.first_name} onOpenInspections={() => navigate("inspections")} />
        )}
        {page === "inspections" && <InspectionWorkspace />}
        {page === "contacts" && <Contacts />}
        <div hidden={page !== "agentChat"}>
          <AgentChat onOpenInspections={() => navigate("inspections")} />
        </div>
        {page === "settings" && <Settings />}
        {page === "profile" && <Profile user={user} onSaved={setUser} />}
      </AppLayout>
    );
  }

  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-6">
          <Brand />
          <p className="text-xs text-muted">{t("tagline")}</p>
        </div>
      </header>
      <main className="mx-auto max-w-md space-y-4 px-4 py-6">
        {error && <p className="error-message" role="alert">{error}</p>}
        {loading ? (
          <p role="status">{t("checkingSession")}</p>
        ) : (
          <section className="panel space-y-4">
            <h1 className="text-2xl font-bold">{t("signInTitle")}</h1>
            <p className="text-sm text-muted">{t("demoSignIn")}</p>
            <form className="grid gap-4" onSubmit={signIn}>
              <label className="field">
                {t("email")}
                <input name="email" type="email" autoComplete="username" required maxLength={254} />
              </label>
              <label className="field">
                {t("password")}
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="button button-primary" disabled={busy} type="submit">
                {busy ? t("signingIn") : t("signIn")}
              </button>
            </form>
          </section>
        )}
      </main>
    </>
  );
}
