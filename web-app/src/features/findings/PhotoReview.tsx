import { useEffect, useState } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import type { Photo } from "../inspections/types";
import { FindingReview } from "./FindingReview";
import type { Finding, PhotoAnalysis } from "./types";

const danger = {
  high: { label: "dangerHigh", line: "#fb555d", fill: "rgb(235 36 51 / 38%)" },
  medium: { label: "dangerMedium", line: "#ffc34a", fill: "rgb(245 158 11 / 34%)" },
  low: { label: "dangerLow", line: "#38dfb6", fill: "rgb(16 185 129 / 32%)" },
  unknown: { label: "dangerUnknown", line: "#c8d5ec", fill: "rgb(120 142 177 / 34%)" },
} as const;

const deliveryLabels = {
  PENDING: "alertPending", SENDING: "alertSending", SENT: "alertSent", FAILED: "alertFailed",
  NEEDS_SETUP: "alertNeedsSetup", WAITING_CONTACTS: "alertNeedsContacts",
  UNCERTAIN: "alertUncertain", SKIPPED: "alertSkipped",
} as const;

interface PhotoReviewProps {
  photo: Photo;
  photos: Photo[];
  analyzeOnLoad: boolean;
}

export function PhotoReview({ photo, photos, analyzeOnLoad }: PhotoReviewProps) {
  const { t } = usePreferences();
  const [analysis, setAnalysis] = useState<PhotoAnalysis | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pointedId, setPointedId] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<PhotoAnalysis | null>(`/photos/${photo.id}/analysis`, { signal: controller.signal })
      .then((result) => {
        if (result || !analyzeOnLoad || controller.signal.aborted) return result;
        return request<PhotoAnalysis>(`/photos/${photo.id}/analyze`, {
          method: "POST",
          signal: controller.signal,
        });
      })
      .then((result) => {
        setAnalysis(result);
        setSelectedId(result?.findings[0]?.id ?? null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [photo.id, analyzeOnLoad]);

  const dispatching = analysis?.findings.some((finding) => finding.alert_deliveries.some(
    (delivery) => delivery.state === "PENDING" || delivery.state === "SENDING",
  ));
  useEffect(() => {
    if (!dispatching) return;
    const controller = new AbortController();
    const timer = window.setInterval(async () => {
      try {
        const refreshed = await request<PhotoAnalysis | null>(`/photos/${photo.id}/analysis`, { signal: controller.signal });
        if (controller.signal.aborted || !refreshed) return;
        const matches = new Map(refreshed.findings.map((item) => [item.id, item]));
        setAnalysis((current) => current && {
          ...current,
          findings: current.findings.map((item) => {
            const latest = matches.get(item.id);
            return latest ? {
              ...item,
              alert_deliveries: latest.alert_deliveries,
              jira_issue: item.jira_issue?.done ? item.jira_issue : latest.jira_issue ?? item.jira_issue,
            } : item;
          }),
        });
      } catch {
        // A later poll can recover from a temporary connection error.
      }
    }, 4000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [dispatching, photo.id]);

  async function analyze() {
    setAnalyzing(true);
    setError("");
    try {
      const result = await request<PhotoAnalysis>(`/photos/${photo.id}/analyze`, { method: "POST" });
      setAnalysis(result);
      setSelectedId(result.findings[0]?.id ?? null);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setAnalyzing(false);
    }
  }

  function replaceFinding(updated: Finding) {
    setAnalysis((current) => current && {
      ...current,
      findings: current.findings.map((item) => item.id === updated.id ? updated : item),
    });
  }

  const selected = analysis?.findings.find((item) => item.id === selectedId);
  const boxes = (analysis?.findings ?? []).flatMap((item) => {
    const details = item.review ?? item.suggestion;
    return item.status !== "DISMISSED" && details.box_2d ? [{ item, details, box: details.box_2d }] : [];
  });
  const pointed = boxes.find(({ item }) => item.id === pointedId)
    ?? boxes.find(({ item }) => item.id === selectedId);
  const levels = [...new Set(boxes.map(({ item }) => item.suggestion.suggested_priority))];
  const deliveries = new Map<string, number>();
  for (const delivery of selected?.alert_deliveries ?? []) {
    const service = delivery.channel === "jira" ? "Jira" : "Gmail";
    const label = `${service} · ${t(deliveryLabels[delivery.state])}`;
    deliveries.set(label, (deliveries.get(label) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <div className="relative mx-auto" style={{ maxWidth: `${photo.width}px` }}>
        <img
          className="block h-auto w-full rounded-lg"
          src={`/api/photos/${photo.id}`}
          alt={t("evidenceAlt")}
          width={photo.width}
          height={photo.height}
        />
        {showBoxes && boxes.map(({ item, details, box }) => {
          const [ymin, xmin, ymax, xmax] = box;
          const level = danger[item.suggestion.suggested_priority];
          return (
            <button
              aria-label={`${details.title} · ${t(level.label)}`}
              aria-pressed={item.id === selectedId}
              className="absolute cursor-pointer rounded-sm border-2 focus-visible:outline-white"
              key={item.id}
              onBlur={() => setPointedId(null)}
              onClick={() => setSelectedId(item.id)}
              onFocus={() => setPointedId(item.id)}
              onPointerEnter={() => setPointedId(item.id)}
              onPointerLeave={() => setPointedId(null)}
              style={{
                top: `${ymin / 10}%`, left: `${xmin / 10}%`,
                width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%`,
                backgroundColor: level.fill, borderColor: level.line,
                boxShadow: item.id === pointed?.item.id
                  ? "0 0 0 2px #101828, inset 0 0 0 1px #fff"
                  : "0 0 0 1px #101828",
              }}
              type="button"
            />
          );
        })}
      </div>
      {boxes.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input checked={showBoxes} onChange={(event) => setShowBoxes(event.target.checked)} type="checkbox" />
              {t("showBoxes")}
            </label>
            {showBoxes && <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {levels.map((level) => (
                <li className="flex items-center gap-2" key={level}>
                  <span className="size-3 rounded-sm border border-ink" style={{ backgroundColor: danger[level].line }} />
                  {t(danger[level].label)}
                </li>
              ))}
            </ul>}
          </div>
          {showBoxes && (
            <div aria-live="polite" className="min-h-24 rounded-lg border-l-4 bg-canvas p-3 text-sm"
              style={{ borderColor: pointed && danger[pointed.item.suggestion.suggested_priority].line }}>
              {pointed ? (
                <>
                  <p className="font-semibold">{pointed.details.title} · {t(danger[pointed.item.suggestion.suggested_priority].label)}</p>
                  <p className="mt-1">{pointed.details.observation}</p>
                  <p className="mt-1 text-muted">{pointed.details.inference}</p>
                </>
              ) : <p className="text-muted">{t("exploreFindingMarkers")}</p>}
            </div>
          )}
        </div>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {loading && <p role="status">{t(analyzeOnLoad ? "analyzing" : "loadingAnalysis")}</p>}
      {!loading && !analysis && (
        <button className="button button-primary" disabled={analyzing} onClick={analyze} type="button">
          {analyzing ? t("analyzing") : t("analyze")}
        </button>
      )}
      {analysis && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold">{t("preliminaryAnalysis")}</h3>
          <p className="text-sm">{analysis.result.summary}</p>
          <details className="rounded-lg border border-line p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{t("viewAnalysisJson")}</summary>
            <pre className="mt-2 max-h-80 overflow-auto rounded bg-canvas p-3 text-xs">{JSON.stringify(analysis.result, null, 2)}</pre>
          </details>
          {analysis.result.image_quality === "insufficient" && (
            <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{t("insufficientImage")}</p>
          )}
          {analysis.result.additional_evidence_required.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">{t("additionalEvidence")}</p>
              <ul className="list-disc pl-5">
                {analysis.result.additional_evidence_required.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          )}
          {analysis.result.limitations.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">{t("limitations")}</p>
              <ul className="list-disc pl-5">
                {analysis.result.limitations.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          )}
          {analysis.findings.length === 0 ? (
            <p className="text-sm text-muted">{t("noVisibleFindings")}</p>
          ) : (
            <label className="field">
              {t("findingToReview")}
              <select value={selectedId ?? ""} onChange={(event) => setSelectedId(event.target.value)}>
                {analysis.findings.map((item) => (
                  <option key={item.id} value={item.id}>{(item.review ?? item.suggestion).title}</option>
                ))}
              </select>
            </label>
          )}
          {deliveries.size > 0 && (
            <div className="space-y-2 rounded-lg border border-line p-3 text-sm" aria-live="polite">
              <h4 className="font-semibold">{t("automaticAlert")}</h4>
              <ul className="flex flex-wrap gap-2">
                {[...deliveries].map(([label, count]) => (
                  <li className="rounded bg-canvas px-3 py-1" key={label}>{label}{count > 1 ? ` ×${count}` : ""}</li>
                ))}
              </ul>
              {selected?.status === "DRAFT" && selected.jira_issue?.issue_key && (
                <a className="font-semibold text-accent underline"
                  href={`https://${selected.jira_issue.site}/browse/${selected.jira_issue.issue_key}`}
                  rel="noreferrer" target="_blank">{selected.jira_issue.issue_key}</a>
              )}
            </div>
          )}
          {selected && (
            <FindingReview key={selected.id} finding={selected} photo={photo} photos={photos} onReview={replaceFinding} />
          )}
        </section>
      )}
    </div>
  );
}
