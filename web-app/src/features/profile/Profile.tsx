import { useState } from "react";
import type { FormEvent } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import type { UserProfile } from "./types";

interface ProfileProps {
  user: UserProfile;
  onSaved: (updated: UserProfile) => void;
}

function PersonalDetails({ user, onSaved }: ProfileProps) {
  const { t } = usePreferences();
  const [draft, setDraft] = useState(user);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const emailChanged = draft.email.trim().toLowerCase() !== user.email.toLowerCase();

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const updated = await request<UserProfile>("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          ...draft,
          ...(emailChanged && { current_password: values.get("current_password") }),
        }),
      });
      setDraft(updated);
      onSaved(updated);
      setSaved(true);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel space-y-4" aria-labelledby="personal-details-title">
      <h2 id="personal-details-title" className="text-xl font-bold">{t("personalDetails")}</h2>
      <form className="grid gap-4" onSubmit={saveProfile} onChange={() => setSaved(false)}>
        <fieldset className="grid gap-4" disabled={busy}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">
              {t("firstName")}
              <input
                autoComplete="given-name"
                maxLength={80}
                onChange={(event) => setDraft({ ...draft, first_name: event.currentTarget.value })}
                required
                value={draft.first_name}
              />
            </label>
            <label className="field">
              {t("lastName")}
              <input
                autoComplete="family-name"
                maxLength={80}
                onChange={(event) => setDraft({ ...draft, last_name: event.currentTarget.value })}
                value={draft.last_name}
              />
            </label>
          </div>
          <label className="field">
            {t("email")}
            <input
              autoComplete="email"
              maxLength={254}
              onChange={(event) => setDraft({ ...draft, email: event.currentTarget.value })}
              required
              type="email"
              value={draft.email}
            />
          </label>
          {emailChanged && (
            <label className="field">
              {t("currentPassword")}
              <input autoComplete="current-password" name="current_password" required type="password" />
              <span className="text-xs font-normal text-muted">{t("confirmEmailChange")}</span>
            </label>
          )}
        </fieldset>
        {error && <p className="error-message" role="alert">{error}</p>}
        {saved && <p className="success-message" role="status">{t("profileSaved")}</p>}
        <button className="button button-primary justify-self-start" disabled={busy} type="submit">
          {busy ? t("saving") : t("saveChanges")}
        </button>
      </form>
    </section>
  );
}

function PasswordForm() {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = values.get("new_password");
    setSaved(false);
    if (password !== values.get("confirmation")) {
      setError(t("passwordsDoNotMatch"));
      return;
    }

    setBusy(true);
    setError("");
    try {
      await request<void>("/auth/password", {
        method: "PUT",
        body: JSON.stringify({ current_password: values.get("current_password"), new_password: password }),
      });
      form.reset();
      setSaved(true);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel space-y-4" aria-labelledby="password-title">
      <h2 id="password-title" className="text-xl font-bold">{t("changePassword")}</h2>
      <form className="grid gap-4" onSubmit={changePassword} onChange={() => setSaved(false)}>
        <fieldset className="grid gap-4" disabled={busy}>
          <label className="field">
            {t("currentPassword")}
            <input autoComplete="current-password" name="current_password" required type="password" />
          </label>
          <label className="field">
            {t("newPassword")}
            <input
              aria-describedby="password-length"
              autoComplete="new-password"
              minLength={12}
              maxLength={1024}
              name="new_password"
              required
              type="password"
            />
            <span id="password-length" className="text-xs font-normal text-muted">{t("passwordLength")}</span>
          </label>
          <label className="field">
            {t("confirmPassword")}
            <input autoComplete="new-password" name="confirmation" required type="password" />
          </label>
        </fieldset>
        {error && <p className="error-message" role="alert">{error}</p>}
        {saved && <p className="success-message" role="status">{t("passwordChanged")}</p>}
        <button className="button button-primary justify-self-start" disabled={busy} type="submit">
          {busy ? t("saving") : t("changePassword")}
        </button>
      </form>
    </section>
  );
}

export function Profile({ user, onSaved }: ProfileProps) {
  const { t } = usePreferences();
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">{t("profile")}</h1>
      <PersonalDetails user={user} onSaved={onSaved} />
      <PasswordForm />
    </div>
  );
}
