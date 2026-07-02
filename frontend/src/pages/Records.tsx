import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api } from "../lib/api";

type RecordKind = "incidents" | "patrols" | "access-logs" | "observations";

const labels: Record<RecordKind, string> = {
  incidents: "Incidents",
  patrols: "Rondes",
  "access-logs": "Accès",
  observations: "Observations"
};

export function Records({ isSupervisor }: { isSupervisor: boolean }) {
  const [kind, setKind] = useState<RecordKind>("incidents");
  const [rows, setRows] = useState<any[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [riskLevel, setRiskLevel] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (riskLevel) params.set("riskLevel", riskLevel);
    api<any[]>(`/${kind}?${params.toString()}`).then(setRows);
  }, [kind, from, to, riskLevel]);

  async function downloadReport() {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (riskLevel) params.set("riskLevel", riskLevel);
    const response = await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:4000/api"}/reports/pdf?${params.toString()}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
    });
    if (!response.ok) {
      throw new Error("Contexte utilisateur invalide pour le rapport PDF");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "rapport-securite-terrain.pdf";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel records">
      <div className="records-toolbar">
        <div className="tabs compact">
          {(Object.keys(labels) as RecordKind[]).map((item) => (
            <button key={item} className={kind === item ? "active" : ""} onClick={() => setKind(item)}>
              {labels[item]}
            </button>
          ))}
        </div>
        <div className="filters">
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          <select value={riskLevel} onChange={(event) => setRiskLevel(event.target.value)}>
            <option value="">Tous risques</option>
            <option value="LOW">Faible</option>
            <option value="MEDIUM">Moyen</option>
            <option value="HIGH">Élevé</option>
            <option value="CRITICAL">Critique</option>
          </select>
          {isSupervisor && <button onClick={downloadReport}><Download size={17} /> PDF</button>}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Risque</th>
              <th>Résumé</th>
              <th>Lieu/zone</th>
              <th>Agent</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{formatDate(row.occurredAt || row.startedAt || row.enteredAt || row.observedAt)}</td>
                <td><span className={`risk ${String(row.riskLevel).toLowerCase()}`}>{row.riskLevel}</span></td>
                <td>{row.type || row.site || row.personName || row.category}</td>
                <td>{row.location || row.zone}</td>
                <td>{row.agent?.name || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("fr-CA", { dateStyle: "short", timeStyle: "short" });
}
