import { useEffect, useState } from "react";
import { Activity, CalendarClock, CalendarDays, ClipboardList, DoorOpen, FileText, Home as HomeIcon, LogOut, MessageSquareWarning, Settings, ShieldAlert } from "lucide-react";
import { Admin } from "./pages/Admin";
import { Dashboard } from "./pages/Dashboard";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { QuickEntry } from "./pages/QuickEntry";
import { Records } from "./pages/Records";
import { Reports } from "./pages/Reports";
import { Complaints } from "./pages/Complaints";
import { Availability } from "./pages/Availability";
import { ResetPassword } from "./pages/ResetPassword";
import { Shifts } from "./pages/Shifts";
import { api, type Session } from "./lib/api";
import type { Shift } from "./lib/types";

type View = "home" | "entry" | "shifts" | "availability" | "dashboard" | "records" | "reports" | "complaints" | "admin";

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingContext, setCheckingContext] = useState(true);
  const [view, setView] = useState<View>("home");
  const [activeShift, setActiveShift] = useState<Shift | null>(null);
  const resetToken = new URLSearchParams(window.location.search).get("resetToken");

  useEffect(() => {
    const token = localStorage.getItem("token");
    const user = localStorage.getItem("user");
    if (!token || !user) {
      setCheckingContext(false);
      return;
    }

    api<{ user: Session["user"] }>("/auth/me")
      .then(({ user: verifiedUser }) => {
        localStorage.setItem("user", JSON.stringify(verifiedUser));
        setSession({ token, user: verifiedUser });
      })
      .catch(() => {
        localStorage.clear();
        setSession(null);
      })
      .finally(() => setCheckingContext(false));
  }, []);

  async function refreshShiftContext() {
    if (!localStorage.getItem("token")) return setActiveShift(null);
    try { setActiveShift(await api<Shift | null>("/shifts/current")); } catch { setActiveShift(null); }
  }

  useEffect(() => {
    if (!session) return;
    refreshShiftContext();
    const onFocus = () => refreshShiftContext();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [session?.user.id]);

  useEffect(() => {
    if (view === "entry" && !activeShift) setView("home");
  }, [activeShift, view]);

  if (resetToken) {
    return <ResetPassword token={resetToken} onDone={() => { window.history.replaceState({}, "", window.location.pathname); window.location.reload(); }} />;
  }

  if (checkingContext) {
    return (
      <main className="login-page">
        <section className="login-panel">
          <div className="brand login-brand">
            <ShieldAlert size={30} />
            <div>
              <strong>Sécurité Terrain</strong>
              <span>Vérification du contexte</span>
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (!session) {
    return <Login onLogin={setSession} />;
  }

  const isSupervisor = session.user.role === "SUPERVISOR" || session.user.role === "ADMIN";
  const isAdmin = session.user.role === "ADMIN";
  const title = {
    home: "Accueil",
    entry: "Saisie rapide",
    shifts: "Quarts de travail",
    availability: "Disponibilités",
    dashboard: "Supervision",
    records: "Registres",
    reports: "Rapports",
    complaints: "Plaintes",
    admin: "Admin"
  }[view];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <ShieldAlert size={28} />
          <div>
            <strong>Sécurité Terrain</strong>
            <span>{session.user.name}</span>
          </div>
        </div>
        <nav>
          <button className={view === "home" ? "active" : ""} onClick={() => setView("home")}>
            <HomeIcon size={18} /> Accueil
          </button>
          {activeShift && <button className={view === "entry" ? "active" : ""} onClick={() => setView("entry")}>
            <ClipboardList size={18} /> Saisie rapide
          </button>}
          <button className={view === "shifts" ? "active" : ""} onClick={() => setView("shifts")}>
            <CalendarClock size={18} /> Quarts
          </button>
          <button className={view === "availability" ? "active" : ""} onClick={() => setView("availability")}>
            <CalendarDays size={18} /> Disponibilités
          </button>
          {isSupervisor && (
            <button className={view === "dashboard" ? "active" : ""} onClick={() => setView("dashboard")}>
              <Activity size={18} /> Dashboard
            </button>
          )}
          <button className={view === "records" ? "active" : ""} onClick={() => setView("records")}>
            <DoorOpen size={18} /> Registres
          </button>
          {isSupervisor && (
            <button className={view === "reports" ? "active" : ""} onClick={() => setView("reports")}>
              <FileText size={18} /> Rapports
            </button>
          )}
          {(
            <button className={view === "complaints" ? "active" : ""} onClick={() => setView("complaints")}>
              <MessageSquareWarning size={18} /> Plaintes
            </button>
          )}
          {isAdmin && (
            <button className={view === "admin" ? "active" : ""} onClick={() => setView("admin")}>
              <Settings size={18} /> Admin
            </button>
          )}
        </nav>
        <button
          className="logout"
          onClick={() => {
            localStorage.clear();
            setSession(null);
            setActiveShift(null);
          }}
        >
          <LogOut size={18} /> Déconnexion
        </button>
      </aside>
      <main className="content">
        <header className="topbar">
          <div>
            <h1>{title}</h1>
            <p>{session.user.role.toLowerCase()} connecté</p>
          </div>
        </header>
        {view === "home" && <Home user={session.user} hasActiveShift={Boolean(activeShift)} onNavigate={setView} />}
        {view === "entry" && activeShift && <QuickEntry currentUser={session.user} shift={activeShift} />}
        {view === "shifts" && <Shifts isSupervisor={isSupervisor} isAdmin={isAdmin} user={session.user} onContextChange={refreshShiftContext} />}
        {view === "availability" && <Availability currentUser={session.user} isSupervisor={isSupervisor} />}
        {view === "dashboard" && isSupervisor && <Dashboard />}
        {view === "records" && <Records isSupervisor={isSupervisor} />}
        {view === "reports" && isSupervisor && <Reports />}
        {view === "complaints" && <Complaints currentUser={session.user} />}
        {view === "admin" && isAdmin && <Admin currentUser={session.user} />}
      </main>
    </div>
  );
}
