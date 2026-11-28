import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";

interface Contact {
  id: string;
  email: string;
}

export function Contacts() {
  const { t } = usePreferences();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [email, setEmail] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<Contact[]>("/contacts", { signal: controller.signal })
      .then(setContacts)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [loadVersion]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      const contact = await request<Contact>("/contacts", {
        method: "POST", body: JSON.stringify({ email: email.trim() }),
      });
      setContacts((items) => [...(items ?? []).filter((item) => item.id !== contact.id), contact]
        .sort((left, right) => left.email.localeCompare(right.email)));
      setEmail("");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(false);
    }
  }

  async function remove(id: string) {
    setWorking(true);
    setError("");
    try {
      await request<void>(`/contacts/${id}`, { method: "DELETE" });
      setContacts((items) => items?.filter((item) => item.id !== id) ?? []);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <div>
        <h1 className="text-3xl font-bold">{t("contacts")}</h1>
        <p className="mt-1 text-sm text-muted">{t("contactsIntro")}</p>
      </div>
      <section className="panel max-w-3xl space-y-4">
        {error && <p className="error-message" role="alert">{error}</p>}
        {!contacts ? (
          error ? (
            <button className="button" type="button" onClick={() => {
              setError("");
              setLoadVersion((version) => version + 1);
            }}>{t("retry")}</button>
          ) : <p role="status">{t("loadingContacts")}</p>
        ) : (
          <>
            <form className="flex flex-wrap items-end gap-3" onSubmit={add}>
              <label className="field min-w-0 flex-1">
                {t("email")}
                <input disabled={working} maxLength={254} onChange={(event) => setEmail(event.target.value)}
                  required type="email" value={email} />
              </label>
              <button className="button button-primary" disabled={working} type="submit">{t("addContact")}</button>
            </form>
            {contacts.length === 0 && <p className="text-sm text-muted">{t("noContacts")}</p>}
            <ul className="divide-y divide-line">
              {contacts.map((contact) => (
                <li className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3" key={contact.id}>
                  <span className="min-w-0 text-sm wrap-anywhere">{contact.email}</span>
                  <button aria-label={t("removeContactFor", { email: contact.email })} className="button" disabled={working}
                    onClick={() => remove(contact.id)} type="button">{t("removeContact")}</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
