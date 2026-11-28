import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Dashboard } from "../features/dashboard/Dashboard";
import { InspectionWorkspace } from "../features/inspections/InspectionWorkspace";
import { ApiError, errorMessage, request } from "../services/api";

interface DemoUser {
  email: string;
}

export function App() {
  const [user, setUser] = useState<DemoUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState<"home" | "inspections">("home");

  useEffect(() => {
    const controller = new AbortController();
    request<DemoUser>("/auth/me", { signal: controller.signal })
      .then(setUser)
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
      const session = await request<DemoUser>("/auth/login", {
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

  function openInspections() {
    setPage("inspections");
    window.scrollTo(0, 0);
  }

  return (
    <>
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="material-icons app-icon text-emerald-300" aria-hidden="true">verified_user</span>
            <div>
              <p className="font-bold tracking-wide">SOMAI</p>
              <p className="text-xs text-slate-300">De la evidencia a la prevención</p>
            </div>
          </div>
          {user && (
            <button
              className="button border-slate-500 bg-transparent"
              disabled={busy}
              onClick={signOut}
              type="button"
            >
              Cerrar sesión
            </button>
          )}
        </div>
      </header>
      {user && (
        <nav aria-label="Navegación principal" className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl gap-4 px-4 sm:px-6">
            <button
              aria-current={page === "home" ? "page" : undefined}
              className="min-h-11 border-b-2 border-transparent px-2 text-sm font-semibold text-slate-600 aria-[current=page]:border-accent aria-[current=page]:text-ink"
              onClick={() => setPage("home")}
              type="button"
            >
              Inicio
            </button>
            <button
              aria-current={page === "inspections" ? "page" : undefined}
              className="min-h-11 border-b-2 border-transparent px-2 text-sm font-semibold text-slate-600 aria-[current=page]:border-accent aria-[current=page]:text-ink"
              onClick={openInspections}
              type="button"
            >
              Inspecciones
            </button>
          </div>
        </nav>
      )}
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        {error && <p className="error-message" role="alert">{error}</p>}
        {loading ? (
          <p role="status">Comprobando sesión...</p>
        ) : user && page === "home" ? (
          <Dashboard onOpenInspections={openInspections} />
        ) : user ? (
          <InspectionWorkspace />
        ) : (
          <section className="panel mx-auto mt-8 max-w-md space-y-4">
            <h1 className="text-2xl font-bold">Acceso SOMAI</h1>
            <p className="text-sm text-slate-600">Ingresa con la cuenta de demostración.</p>
            <form className="grid gap-4" onSubmit={signIn}>
              <label className="field">
                Correo electrónico
                <input name="email" type="email" autoComplete="username" required maxLength={254} />
              </label>
              <label className="field">
                Contraseña
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="button button-primary" disabled={busy} type="submit">
                {busy ? "Ingresando..." : "Iniciar sesión"}
              </button>
            </form>
          </section>
        )}
      </main>
    </>
  );
}
