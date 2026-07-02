import { Activity, CalendarClock, CalendarDays, ClipboardList, DoorOpen, FileText, MessageSquareWarning } from "lucide-react";
import type { User } from "../lib/api";

export function Home({ user, hasActiveShift, onNavigate }: { user: User; hasActiveShift: boolean; onNavigate: (view: "shifts" | "availability" | "entry" | "records" | "dashboard" | "reports" | "complaints") => void }) {
  const isSupervisor = user.role === "SUPERVISOR" || user.role === "ADMIN";

  return (
    <section className="home-grid">
      <button className="home-tile" onClick={() => onNavigate("shifts")}>
        <CalendarClock size={22} />
        <strong>Quarts</strong>
        <span>Planning, tâches, heures et paie.</span>
      </button>
      <button className="home-tile" onClick={() => onNavigate("availability")}>
        <CalendarDays size={22} />
        <strong>Disponibilités</strong>
        <span>Créneaux hebdomadaires pour le travail.</span>
      </button>
      {hasActiveShift && <button className="home-tile" onClick={() => onNavigate("entry")}>
        <ClipboardList size={22} />
        <strong>Saisie rapide</strong>
        <span>Ajouter rapidement une saisie au quart actif.</span>
      </button>}
      <button className="home-tile" onClick={() => onNavigate("records")}>
        <DoorOpen size={22} />
        <strong>Registres</strong>
        <span>Historique filtrable et export PDF.</span>
      </button>
      {isSupervisor && (
        <button className="home-tile" onClick={() => onNavigate("dashboard")}>
          <Activity size={22} />
          <strong>Supervision</strong>
          <span>Statistiques, alertes et risques.</span>
        </button>
      )}
      {isSupervisor && <button className="home-tile" onClick={() => onNavigate("reports")}><FileText size={22} /><strong>Rapports</strong><span>Rechercher et consulter les rapports de quart.</span></button>}
      <button className="home-tile" onClick={() => onNavigate("complaints")}><MessageSquareWarning size={22} /><strong>Plaintes</strong><span>{isSupervisor ? "Prioriser, assigner et suivre les actions." : "Consulter vos plaintes et leur suivi."}</span></button>
    </section>
  );
}
