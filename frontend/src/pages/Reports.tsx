import { FormEvent, useEffect, useMemo, useState } from "react";
import { Download, FileSearch, FileText } from "lucide-react";
import { api, type User } from "../lib/api";
import { formatDate } from "../lib/date";
import type { ReportRecord } from "../lib/types";

type Filters = { search: string; type: string; agentId: string; site: string; from: string; to: string };
const emptyFilters: Filters = { search: "", type: "", agentId: "", site: "", from: "", to: "" };

export function Reports() {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const selected = useMemo(() => reports.find((report) => report.id === selectedId) || reports[0], [reports, selectedId]);
  const agents = useMemo(() => users.filter((user) => user.isActive !== false), [users]);

  async function load(event?: FormEvent) {
    event?.preventDefault();
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
      const data = await api<ReportRecord[]>(`/shift-reports?${params}`);
      setReports(data);
      if (!data.some((report) => report.id === selectedId)) setSelectedId(data[0]?.id || "");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible");
    }
  }

  useEffect(() => { api<User[]>("/users").then(setUsers).catch(() => setUsers([])); load(); }, []);

  async function downloadReport() {
    const params = new URLSearchParams();
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.agentId) params.set("agentId", filters.agentId);
    const response = await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:4000/api"}/reports/pdf?${params}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
    });
    if (!response.ok) return setError("Rapport PDF indisponible");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "rapport-securite-terrain.pdf";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="registry-page">
      <header className="registry-header"><div><h2>Registre des rapports</h2><p className="hint">Comptes rendus liés aux quarts de travail.</p></div><button className="primary inline" onClick={downloadReport}><Download size={17} /> Export PDF</button></header>
      <form className="registry-filters panel" onSubmit={load}>
        <input value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Rechercher dans les rapports" />
        <select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}><option value="">Tous les types</option><option value="DAILY">Journalier</option><option value="END_SHIFT">Fin de quart</option><option value="SPECIAL">Spécial</option></select>
        <select value={filters.agentId} onChange={(event) => setFilters({ ...filters, agentId: event.target.value })}><option value="">Tous les auteurs</option>{agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select>
        <input value={filters.site} onChange={(event) => setFilters({ ...filters, site: event.target.value })} placeholder="Site" />
        <input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
        <input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
        <button className="primary"><FileSearch size={17} /> Filtrer</button>
        <button type="button" onClick={() => { setFilters(emptyFilters); const params = new URLSearchParams(); api<ReportRecord[]>(`/shift-reports?${params}`).then((data) => { setReports(data); setSelectedId(data[0]?.id || ""); }); }}>Réinitialiser</button>
      </form>
      {error && <p className="error">{error}</p>}
      <div className="registry-workspace">
        <div className="registry-list panel">
          <div className="registry-list-title"><strong>{reports.length} rapport{reports.length > 1 ? "s" : ""}</strong></div>
          {reports.map((report) => <button key={report.id} className={selected?.id === report.id ? "registry-row active" : "registry-row"} onClick={() => setSelectedId(report.id)}><FileText size={18} /><span><strong>{report.title}</strong><small>{report.shift.title} · {report.author.name}</small><small>{formatDate(report.createdAt)}</small></span></button>)}
          {!reports.length && <div className="empty-block"><FileText size={19} /> Aucun rapport trouvé.</div>}
        </div>
        {selected ? <article className="registry-detail panel">
          <div className="detail-title-row"><div><span className="status-pill">{reportTypeLabel(selected.type)}</span><h2>{selected.title}</h2></div><span>{formatDate(selected.createdAt)}</span></div>
          <div className="record-meta"><span><small>Auteur</small>{selected.author.name}</span><span><small>Quart</small>{selected.shift.title}</span><span><small>Site</small>{selected.shift.site} / {selected.shift.zone}</span><span><small>Agent du quart</small>{selected.shift.agent?.name || "Non assigné"}</span></div>
          <div className="report-content">{selected.content}</div>
        </article> : <div className="panel empty-block"><FileText size={19} /> Sélectionnez un rapport.</div>}
      </div>
    </section>
  );
}

function reportTypeLabel(type: ReportRecord["type"]) {
  return { DAILY: "Journalier", END_SHIFT: "Fin de quart", SPECIAL: "Spécial" }[type];
}
