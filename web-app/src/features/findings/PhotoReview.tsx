import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

interface PhotoReviewProps {
  photo: Photo;
  photos: Photo[];
  analyzeOnLoad: boolean;
  onAreaDetected: (areaId: string) => void;
}

interface MarkerTooltip {
  findingId: string;
  x: number;
  y: number;
  fromPointer: boolean;
}

export function PhotoReview({ photo, photos, analyzeOnLoad, onAreaDetected }: PhotoReviewProps) {
  const { t } = usePreferences();
  const [analysis, setAnalysis] = useState<PhotoAnalysis | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<MarkerTooltip | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const tooltipId = useId();
  const tooltipElement = useRef<HTMLDivElement>(null);
  const dismissedMarker = useRef<string | null>(null);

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

  const areaId = analysis?.area_id;
  useEffect(() => {
    if (areaId) onAreaDetected(areaId);
  }, [areaId, onAreaDetected]);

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
  const noVisibleRisks = analysis?.result.image_quality === "adequate" && analysis.result.hazards.length === 0;
  const boxes = (analysis?.findings ?? []).flatMap((item) => {
    const details = item.review ?? item.suggestion;
    const box = details.box_2d;
    if (item.status === "DISMISSED" || !box) return [];
    return [{ item, details, box, area: (box[2] - box[0]) * (box[3] - box[1]) }];
  }).sort((left, right) => right.area - left.area);
  const pointed = showBoxes ? boxes.find(({ item }) => item.id === tooltip?.findingId) : undefined;
  const tooltipMarkerId = pointed?.item.id;
  useLayoutEffect(() => {
    const element = tooltipElement.current;
    if (!element || !tooltip) return;
    const gap = 12;
    const { width, height } = element.getBoundingClientRect();
    const above = tooltip.y - height - gap;
    element.style.left = `${Math.max(gap, Math.min(tooltip.x - width / 2, window.innerWidth - width - gap))}px`;
    element.style.top = `${Math.max(gap, Math.min(
      above >= gap ? above : tooltip.y + gap, window.innerHeight - height - gap,
    ))}px`;
  }, [pointed?.details, tooltip]);

  useEffect(() => {
    if (!tooltipMarkerId) return;
    function dismiss() {
      setTooltip(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        dismissedMarker.current = tooltipMarkerId ?? null;
        dismiss();
      }
    }
    function dismissOutside(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest("[data-finding-marker]")) dismiss();
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("pointerdown", dismissOutside);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("pointerdown", dismissOutside);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [tooltipMarkerId]);

  function showAtMarker(findingId: string, marker: HTMLButtonElement) {
    const rect = marker.getBoundingClientRect();
    setTooltip((current) => current?.findingId === findingId ? current : {
      findingId, x: rect.left + rect.width / 2, y: rect.top, fromPointer: false,
    });
  }

  const levels = [...new Set(boxes.map(({ item }) => item.suggestion.suggested_priority))];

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
              aria-describedby={item.id === pointed?.item.id ? tooltipId : undefined}
              aria-pressed={item.id === selectedId}
              className="absolute cursor-pointer rounded-sm border-2 focus-visible:outline-white"
              data-finding-marker
              key={item.id}
              onBlur={() => setTooltip((current) => current?.findingId === item.id && !current.fromPointer ? null : current)}
              onClick={(event) => {
                setSelectedId(item.id);
                showAtMarker(item.id, event.currentTarget);
              }}
              onFocus={(event) => showAtMarker(item.id, event.currentTarget)}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") {
                  dismissedMarker.current = null;
                  setTooltip({ findingId: item.id, x: event.clientX, y: event.clientY, fromPointer: true });
                }
              }}
              onPointerMove={(event) => {
                const { clientX: x, clientY: y, pointerType } = event;
                if (pointerType !== "touch" && dismissedMarker.current !== item.id) {
                  setTooltip({ findingId: item.id, x, y, fromPointer: true });
                }
              }}
              onPointerLeave={() => {
                setTooltip((current) => current?.findingId === item.id && current.fromPointer ? null : current);
              }}
              style={{
                top: `${ymin / 10}%`, left: `${xmin / 10}%`,
                width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%`,
                backgroundColor: level.fill, borderColor: level.line,
                boxShadow: item.id === (pointed?.item.id ?? selectedId)
                  ? "0 0 0 2px #101828, inset 0 0 0 1px #fff"
                  : "0 0 0 1px #101828",
              }}
              type="button"
            />
          );
        })}
      </div>
      {pointed && createPortal(
        <div
          aria-live="polite"
          className="pointer-events-none fixed z-50 max-h-[calc(100dvh-1.5rem)] w-[min(19rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-line border-l-4 bg-surface p-3 text-sm text-ink wrap-anywhere shadow-lg"
          id={tooltipId}
          ref={tooltipElement}
          role="tooltip"
          style={{ borderLeftColor: danger[pointed.item.suggestion.suggested_priority].line }}
        >
          <p className="font-semibold">{pointed.details.title} · {t(danger[pointed.item.suggestion.suggested_priority].label)}</p>
          <p className="mt-1">{pointed.details.observation}</p>
          <p className="mt-1 text-muted">{pointed.details.inference}</p>
        </div>,
        document.body,
      )}
      {boxes.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input checked={showBoxes} onChange={(event) => {
                setTooltip(null);
                setShowBoxes(event.target.checked);
              }} type="checkbox" />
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
          {noVisibleRisks ? (
            <p className="text-sm" role="status">{t("noVisibleFindings")}</p>
          ) : (
            <p className="text-sm">{analysis.result.summary}</p>
          )}
          <details className="rounded-lg border border-line p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{t("viewAnalysisJson")}</summary>
            <pre className="mt-2 max-h-80 overflow-auto rounded bg-canvas p-3 text-xs">{JSON.stringify(analysis.result, null, 2)}</pre>
          </details>
          {analysis.result.image_quality === "insufficient" && (
            <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{t("insufficientImage")}</p>
          )}
          {!noVisibleRisks && analysis.result.additional_evidence_required.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">{t("additionalEvidence")}</p>
              <ul className="list-disc pl-5">
                {analysis.result.additional_evidence_required.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          )}
          {!noVisibleRisks && analysis.result.limitations.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">{t("limitations")}</p>
              <ul className="list-disc pl-5">
                {analysis.result.limitations.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          )}
          {analysis.findings.length > 0 && (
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
