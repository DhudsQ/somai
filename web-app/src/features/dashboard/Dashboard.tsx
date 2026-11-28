import { usePreferences } from "../../app/preferences";
import { AlertTrends } from "./AlertTrends";
import { JiraResolvedTickets } from "./JiraResolvedTickets";
import { RecentEvidence } from "./RecentEvidence";

interface DashboardProps {
  firstName: string;
  onOpenInspections: () => void;
}

export function Dashboard({ firstName, onOpenInspections }: DashboardProps) {
  const { t } = usePreferences();
  return (
    <>
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-accent">{t("home")}</p>
        <h1 className="text-3xl font-bold wrap-break-word">
          {firstName ? t("welcome", { name: firstName }) : t("welcomeDefault")}
        </h1>
        <p className="mt-1 text-sm text-muted">{t("welcomeSubtitle")}</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AlertTrends />
        <div className="grid min-w-0 gap-4">
          <JiraResolvedTickets />
          <RecentEvidence />
        </div>
      </div>
      <div className="panel flex flex-wrap items-center justify-between gap-3 bg-accent-soft">
        <h2 className="text-lg font-bold">{t("inspections")}</h2>
        <button className="button button-primary" onClick={onOpenInspections} type="button">
          <span className="material-icons app-icon" aria-hidden="true">assignment</span>
          {t("runInspection")}
        </button>
      </div>
    </>
  );
}
