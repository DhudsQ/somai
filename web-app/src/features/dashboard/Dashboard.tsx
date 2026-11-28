import { AlertTrends } from "./AlertTrends";
import { RecentEvidence } from "./RecentEvidence";

interface DashboardProps {
  onOpenInspections: () => void;
}

export function Dashboard({ onOpenInspections }: DashboardProps) {
  return (
    <>
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-accent">Monitoreo SST</p>
        <h1 className="text-3xl font-bold">Inicio</h1>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AlertTrends />
        <RecentEvidence />
      </div>
      <div className="panel flex flex-wrap items-center justify-between gap-3 bg-sky-50">
        <h2 className="text-lg font-bold">Inspecciones</h2>
        <button className="button button-primary" onClick={onOpenInspections} type="button">
          <span className="material-icons app-icon" aria-hidden="true">assignment</span>
          Realizar inspección
        </button>
      </div>
    </>
  );
}
