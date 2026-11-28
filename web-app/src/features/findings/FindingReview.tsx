import { useState } from "react";
import type { FormEvent } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import type { Photo } from "../inspections/types";
import { FindingClosure } from "./FindingClosure";
import { categoryMessages } from "./types";
import type { Finding, HazardDetails } from "./types";

interface FindingReviewProps {
  finding: Finding;
  photo: Photo;
  photos: Photo[];
  onReview: (finding: Finding) => void;
}

const statusLabels = {
  OPEN: "confirmed",
  DISMISSED: "dismissed",
  CLOSED: "findingResolved",
} as const;

const deliveryLabels = {
  PENDING: "alertPending", SENDING: "alertSending", SENT: "alertSent", FAILED: "alertFailed",
  NEEDS_SETUP: "alertNeedsSetup", WAITING_CONTACTS: "alertNeedsContacts",
  UNCERTAIN: "alertUncertain", SKIPPED: "alertSkipped",
} as const;

export function FindingReview({ finding, photo, photos, onReview }: FindingReviewProps) {
  const { t } = usePreferences();
  const { suggestion, review, resolution, status, jira_issue: jiraIssue } = finding;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const deliveries = new Map<string, number>();
  for (const delivery of finding.alert_deliveries) {
    const service = delivery.channel === "jira" ? "Jira" : "Gmail";
    const label = `${service} · ${t(deliveryLabels[delivery.state])}`;
    deliveries.set(label, (deliveries.get(label) ?? 0) + 1);
  }
  const deliveryStatus = deliveries.size > 0 && (
    <ul aria-label={t("automaticAlert")} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      {[...deliveries].map(([label, count]) => (
        <li key={label}>{label}{count > 1 ? ` ×${count}` : ""}</li>
      ))}
      {status === "DRAFT" && jiraIssue?.issue_key && (
        <li>
          <a className="font-semibold text-accent underline"
            href={`https://${jiraIssue.site}/browse/${jiraIssue.issue_key}`}
            rel="noreferrer" target="_blank">{jiraIssue.issue_key}</a>
        </li>
      )}
    </ul>
  );

  async function saveDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (!(submitter instanceof HTMLButtonElement)) return;
    const values = new FormData(event.currentTarget);
    const details: HazardDetails = {
      title: String(values.get("title")),
      observation: String(values.get("observation")),
      inference: String(values.get("inference")),
      category: values.get("category") as HazardDetails["category"],
      box_2d: values.has("keepBox") ? suggestion.box_2d : null,
    };

    setBusy(true);
    setError("");
    try {
      const updated = await request<Finding>(`/findings/${finding.id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision: submitter.value, details }),
      });
      onReview(updated);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function syncJira(action: "create" | "complete") {
    setBusy(true);
    setError("");
    try {
      onReview(await request<Finding>(`/findings/${finding.id}/jira/${action}`, { method: "POST" }));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (status !== "DRAFT") {
    const details = review ?? suggestion;
    return (
      <div className="space-y-2 rounded-xl bg-canvas p-4 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold">{t(statusLabels[status])}</p>
          {deliveryStatus}
        </div>
        <dl className="grid gap-1">
          <dt className="font-semibold">{t("observation")}</dt>
          <dd>{details.observation}</dd>
          <dt className="font-semibold">{t("interpretation")}</dt>
          <dd>{details.inference}</dd>
        </dl>
        {status === "OPEN" && (
          <FindingClosure findingId={finding.id} original={photo} photos={photos} onClose={onReview} />
        )}
        {resolution && (
          <a
            className="inline-block font-semibold text-accent underline"
            href={`/api/photos/${resolution.evidence_photo_id}`}
            target="_blank"
            rel="noreferrer"
          >
            {t("viewClosureEvidence")}
          </a>
        )}
        {status !== "DISMISSED" && (
          <div className="grid justify-items-start gap-2 border-t border-line pt-3">
            {jiraIssue?.issue_key ? (
              <p>
                <a
                  className="font-semibold text-accent underline"
                  href={`https://${jiraIssue.site}/browse/${jiraIssue.issue_key}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {jiraIssue.issue_key}
                </a>
                {" · "}{t(jiraIssue.done ? "jiraDone" : "jiraPending")}
              </p>
            ) : (
              <button className="button" type="button" disabled={busy} onClick={() => syncJira("create")}>
                {t(jiraIssue ? "jiraVerify" : "jiraCreate")}
              </button>
            )}
            {status === "CLOSED" && jiraIssue?.issue_key && !jiraIssue.done && (
              <button className="button" type="button" disabled={busy} onClick={() => syncJira("complete")}>
                {t("jiraComplete")}
              </button>
            )}
            {busy && <p role="status">{t("jiraWorking")}</p>}
            {error && <p className="error-message" role="alert">{error}</p>}
          </div>
        )}
      </div>
    );
  }

  return (
    <form className="grid gap-3 rounded-xl bg-canvas p-4" onSubmit={saveDecision}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted">{t("pendingReview")}</p>
        {deliveryStatus}
      </div>
      <label className="field">
        {t("title")}
        <input name="title" defaultValue={suggestion.title} required maxLength={300} />
      </label>
      <label className="field">
        {t("category")}
        <select name="category" defaultValue={suggestion.category}>
          {Object.entries(categoryMessages).map(([value, label]) => (
            <option value={value} key={value}>{t(label)}</option>
          ))}
        </select>
      </label>
      <label className="field">
        {t("visibleObservation")}
        <textarea name="observation" defaultValue={suggestion.observation} required maxLength={300} rows={2} />
      </label>
      <label className="field">
        {t("preliminaryInterpretation")}
        <textarea name="inference" defaultValue={suggestion.inference} required maxLength={300} rows={2} />
      </label>
      {suggestion.possible_consequences.length > 0 && (
        <p className="text-sm"><strong>{t("consequences")}: </strong>{suggestion.possible_consequences.join("; ")}</p>
      )}
      {suggestion.box_2d && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="keepBox" defaultChecked />
          {t("keepBox")}
        </label>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="button button-primary" disabled={busy} type="submit" value="confirm">{t("confirmFinding")}</button>
        <button className="button" disabled={busy} type="submit" value="dismiss">{t("dismissFinding")}</button>
      </div>
    </form>
  );
}
