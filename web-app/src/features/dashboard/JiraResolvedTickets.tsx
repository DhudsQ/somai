import { useEffect, useState } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";

interface JiraResolved {
  site: string;
  project: string;
  partial: boolean;
  issues: { key: string; summary: string | null; status: string | null }[];
}

export function JiraResolvedTickets() {
  const { t } = usePreferences();
  const [resolved, setResolved] = useState<JiraResolved | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const loading = !resolved && !error;

  useEffect(() => {
    const controller = new AbortController();
    request<JiraResolved>("/dashboard/jira/resolved", { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResolved(data);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="panel min-w-0 space-y-3" aria-labelledby="resolved-jira-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="resolved-jira-title" className="text-xl font-bold">{t("resolvedJira")}</h2>
          {resolved && (
            <p className="mt-1 text-sm text-muted">
              {resolved.project} · {t(resolved.partial ? "recentResolvedJiraCount" : "resolvedJiraCount", {
                count: resolved.issues.length,
              })}
            </p>
          )}
        </div>
        <button className="button" disabled={loading} type="button" onClick={() => {
          setResolved(null);
          setError("");
          setAttempt((value) => value + 1);
        }}>
          {t("refreshJira")}
        </button>
      </div>
      {loading && <p className="text-sm text-muted" role="status">{t("loadingResolvedJira")}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {resolved?.issues.length === 0 && <p className="text-sm text-muted">{t("noResolvedJira")}</p>}
      {!!resolved?.issues.length && (
        <ul className="max-h-72 divide-y divide-line overflow-y-auto">
          {resolved.issues.map((issue) => (
            <li className="flex items-start justify-between gap-3 py-2.5" key={issue.key}>
              <a className="min-w-0 rounded px-0.5 text-sm font-medium wrap-anywhere hover:text-accent"
                href={`https://${resolved.site}/browse/${issue.key}`} target="_blank" rel="noreferrer">
                <span className="block text-xs font-semibold text-accent">{issue.key}</span>
                {issue.summary}
              </a>
              <span className="shrink-0 rounded-full bg-positive-soft px-2 py-1 text-xs font-semibold text-positive">
                {issue.status ?? t("jiraDone")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
