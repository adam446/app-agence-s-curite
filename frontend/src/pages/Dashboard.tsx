import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, ClipboardList, LogIn, MessageSquareWarning, Users } from "lucide-react";
import { api } from "../lib/api";

type DashboardData = {
  statusCounts: {
    activeShifts: number;
    activeMembers: number;
    openTasks: number;
    openComplaints: number;
    departureReviews: number;
  };
  alerts: { id: string; kind: string; riskLevel: string; title: string; date: string }[];
};

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);

  useEffect(() => { api<DashboardData>("/dashboard").then(setData); }, []);
  if (!data) return <section className="panel">Chargement...</section>;

  return (
    <div className="dashboard">
      <section className="stats-grid operational-stats">
        <Stat icon={<LogIn />} label="Quarts actifs" value={data.statusCounts.activeShifts} />
        <Stat icon={<Users />} label="Membres en poste" value={data.statusCounts.activeMembers} />
        <Stat icon={<ClipboardList />} label="Tâches ouvertes" value={data.statusCounts.openTasks} />
        <Stat icon={<MessageSquareWarning />} label="Plaintes ouvertes" value={data.statusCounts.openComplaints} />
        <Stat icon={<AlertCircle />} label="Départs à documenter" value={data.statusCounts.departureReviews} />
      </section>
      <section className="panel">
        <h2>Alertes prioritaires</h2>
        <div className="alert-list">
          {data.alerts.map((alert) => <div className="alert-row" key={`${alert.kind}-${alert.id}`}><span className={`risk ${alert.riskLevel.toLowerCase()}`}>{alert.riskLevel}</span><strong>{alert.kind}</strong><span>{alert.title}</span><time>{new Date(alert.date).toLocaleString("fr-CA")}</time></div>)}
          {!data.alerts.length && <p className="hint">Aucune alerte active.</p>}
        </div>
      </section>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return <div className="stat">{icon}<span>{label}</span><strong>{value}</strong></div>;
}
