import { useEffect, useState } from "react";
import { errorMessage, request } from "../../services/api";

const periods = {
  week: "Esta semana",
  month: "Este mes",
  year: "Este año",
} as const;

type Period = keyof typeof periods;

interface AlertBucket {
  date: string;
  alerts: number;
  resolved: number;
  average_resolution_seconds: number | null;
}

interface AlertSummary extends Omit<AlertBucket, "date"> {
  start: string;
  end: string;
  buckets: AlertBucket[];
}

const fullDate = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("es-PE", {
  weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
});
const monthLabel = new Intl.DateTimeFormat("es-PE", { month: "long", timeZone: "UTC" });

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return "< 1 min";

  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const parts = [];
  if (days) parts.push(`${days} d`);
  if (hours) parts.push(`${hours} h`);
  if (minutes % 60) parts.push(`${minutes % 60} min`);
  return parts.join(" ");
}

export function AlertTrends() {
  const [period, setPeriod] = useState<Period>("week");
  const [summary, setSummary] = useState<AlertSummary | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<AlertSummary>(`/dashboard/alerts?period=${period}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setSummary(data);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [period, attempt]);

  const maxAlerts = summary ? Math.max(1, ...summary.buckets.map((bucket) => bucket.alerts)) : 1;
  const label = period === "year" ? monthLabel : dayLabel;

  return (
    <section className="panel min-w-0 space-y-4" aria-labelledby="alerts-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="alerts-title" className="text-xl font-bold">Alertas</h2>
          <p className="text-sm text-slate-600">Detecciones de Gemini</p>
        </div>
        <label className="field min-w-36">
          <span className="sr-only">Periodo de alertas</span>
          <select
            value={period}
            onChange={(event) => {
              const nextPeriod = event.currentTarget.value as Period;
              if (nextPeriod === period) return;
              setSummary(null);
              setError("");
              setPeriod(nextPeriod);
            }}
          >
            {Object.entries(periods).map(([value, text]) => (
              <option key={value} value={value}>{text}</option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <div className="space-y-2">
          <p className="error-message" role="alert">{error}</p>
          <button
            className="button"
            onClick={() => {
              setError("");
              setAttempt((value) => value + 1);
            }}
            type="button"
          >
            Reintentar
          </button>
        </div>
      )}
      {!summary && !error && <p className="text-sm text-slate-600" role="status">Cargando alertas…</p>}
      {summary && (
        <>
          <p className="text-xs font-medium text-slate-600">
            {fullDate.formatRange(new Date(summary.start), new Date(summary.end))}
          </p>
          <dl className="grid gap-2 min-[420px]:grid-cols-3">
            <div className="rounded-lg bg-sky-50 px-3 py-2">
              <dt className="text-xs font-semibold text-ink">Alertas</dt>
              <dd className="text-lg font-bold tabular-nums">{summary.alerts}</dd>
            </div>
            <div className="rounded-lg bg-emerald-50 px-3 py-2">
              <dt className="text-xs font-semibold text-ink">Resueltas</dt>
              <dd className="text-lg font-bold tabular-nums">{summary.resolved}</dd>
            </div>
            <div className="rounded-lg bg-slate-100 px-3 py-2">
              <dt className="text-xs font-semibold text-ink">Tiempo medio</dt>
              <dd className="text-lg font-bold tabular-nums">
                {formatDuration(summary.average_resolution_seconds)}
              </dd>
            </div>
          </dl>
          <div className="max-h-80 overflow-auto rounded-lg border border-slate-200" tabIndex={0} role="region" aria-label="Detalle de alertas por fecha">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-slate-100 text-xs text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2">{period === "year" ? "Mes" : "Día"}</th>
                  <th scope="col" className="w-1/2 px-3 py-2">Alertas</th>
                  <th scope="col" className="px-3 py-2 text-right">Tiempo medio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.buckets.map((bucket) => (
                  <tr key={bucket.date}>
                    <th scope="row" className="px-3 py-2 text-xs font-medium capitalize">
                      <time dateTime={bucket.date}>{label.format(new Date(bucket.date))}</time>
                    </th>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="min-w-5 text-right text-xs font-semibold tabular-nums">{bucket.alerts}</span>
                        <div className="h-2 min-w-8 flex-1 rounded-full bg-slate-100" aria-hidden="true">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${(100 * bucket.alerts) / maxAlerts}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-xs whitespace-nowrap tabular-nums">
                      {formatDuration(bucket.average_resolution_seconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {summary.resolved === 0 && <p className="text-xs text-slate-600">Sin cierres registrados en este periodo.</p>}
        </>
      )}
    </section>
  );
}
