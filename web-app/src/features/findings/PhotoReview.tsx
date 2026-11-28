import { useEffect, useState } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";
import type { Photo } from "../inspections/types";
import { FindingReview } from "./FindingReview";
import type { Finding, PhotoAnalysis } from "./types";

interface PhotoReviewProps {
  photo: Photo;
  photos: Photo[];
}

export function PhotoReview({ photo, photos }: PhotoReviewProps) {
  const { t } = usePreferences();
  const [analysis, setAnalysis] = useState<PhotoAnalysis | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<PhotoAnalysis | null>(`/photos/${photo.id}/analysis`, { signal: controller.signal })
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
  }, [photo.id]);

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
  const hasBoxes = analysis?.findings.some(
    (item) => item.status !== "DISMISSED" && (item.review ?? item.suggestion).box_2d,
  );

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
        {showBoxes && hasBoxes && (
          // The image is never cropped; the overlay uses the same normalized space.
          <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none">
            {analysis?.findings.map((item) => {
              const box = (item.review ?? item.suggestion).box_2d;
              if (!box || item.status === "DISMISSED") return null;
              const [ymin, xmin, ymax, xmax] = box;
              return (
                <rect
                  key={item.id}
                  x={xmin}
                  y={ymin}
                  width={xmax - xmin}
                  height={ymax - ymin}
                  fill="none"
                  stroke={item.id === selectedId ? "#34d399" : "#f59e0b"}
                  strokeWidth={item.id === selectedId ? 4 : 2}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
        )}
      </div>
      {hasBoxes && (
        <label className="flex items-center gap-2 text-sm">
          <input checked={showBoxes} onChange={(event) => setShowBoxes(event.target.checked)} type="checkbox" />
          {t("showBoxes")}
        </label>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {loading && <p role="status">{t("loadingAnalysis")}</p>}
      {!loading && !analysis && (
        <button className="button button-primary" disabled={analyzing} onClick={analyze} type="button">
          {analyzing ? t("analyzing") : t("analyze")}
        </button>
      )}
      {analysis && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold">{t("preliminaryAnalysis")}</h3>
          <p className="text-sm">{analysis.result.summary}</p>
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
          {selected && (
            <FindingReview key={selected.id} finding={selected} photo={photo} photos={photos} onReview={replaceFinding} />
          )}
        </section>
      )}
    </div>
  );
}
