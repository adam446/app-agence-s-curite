import { FormEvent, useEffect, useMemo, useState } from "react";
import { Mail, Pencil, UserCheck, UserPlus, UserX, X } from "lucide-react";
import { api, type User } from "../lib/api";

export function Admin({ currentUser }: { currentUser: User }) {
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [debugOpen, setDebugOpen] = useState(false);

  async function load() {
    setUsers(await api<User[]>("/users"));
  }

  useEffect(() => {
    load();
    const onFocus = () => load();
    const onAccountsChanged = () => load();
    window.addEventListener("focus", onFocus);
    window.addEventListener("accounts:changed", onAccountsChanged as EventListener);
    const interval = window.setInterval(load, 10000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("accounts:changed", onAccountsChanged as EventListener);
      window.clearInterval(interval);
    };
  }, []);

  const filtered = useMemo(() => users.filter((user) => `${user.name} ${user.email} ${user.role}`.toLowerCase().includes(search.toLowerCase())), [users, search]);
  const now = Date.now();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const body = { name: data.name, email: data.email, role: data.role };
    try {
      if (editing === "new") {
        await api("/users", { method: "POST", body: JSON.stringify(body) });
        setMessage("Compte créé et courriel d’invitation envoyé.");
      } else if (editing) {
        await api(`/users/${editing.id}`, { method: "PATCH", body: JSON.stringify(body) });
        setMessage("Compte mis à jour.");
      }
      setEditing(null);
      setError("");
      await load();
      window.dispatchEvent(new Event("accounts:changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Opération impossible");
    }
  }

  async function toggle(user: User) {
    try {
      await api(`/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !user.isActive }) });
      setMessage(user.isActive ? "Compte désactivé." : "Compte activé.");
      await load();
      window.dispatchEvent(new Event("accounts:changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Opération impossible");
    }
  }

  async function sendReset(user: User) {
    try {
      await api(`/users/${user.id}/password-reset`, { method: "POST" });
      setMessage(`Lien envoyé à ${user.email}.`);
      window.dispatchEvent(new Event("accounts:changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible");
    }
  }

  return (
    <section className="admin-page">
      <div className="admin-toolbar">
        <div><h2>Comptes utilisateurs</h2><p className="hint">Création, accès, rôles et mots de passe.</p></div>
        <div className="admin-toolbar-actions">
          <button type="button" className="inline" onClick={() => setDebugOpen((value) => !value)}>{debugOpen ? "Masquer debug" : "Debug"}</button>
          <button className="primary inline" onClick={() => setEditing("new")}><UserPlus size={17} /> Nouveau compte</button>
        </div>
      </div>
      <div className="panel">
        <input className="admin-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un nom, courriel ou rôle" />
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Utilisateur</th><th>Rôle</th><th>État</th><th>Mot de passe</th><th>Actions</th></tr></thead>
            <tbody>{filtered.map((user) => (
              <tr key={user.id}>
                <td><strong>{user.name}</strong><span>{user.email}</span></td>
                <td>{roleLabel(user.role)}</td>
                <td>
                  <span className={`account-status ${accountClass(user, now)}`}>{accountLabel(user, now)}</span>
                  {accountHint(user, now) && <small className="hint account-status-detail">{accountHint(user, now)}</small>}
                  {debugOpen && <small className="hint account-status-detail">active={String(user.isActive)} | suspendedAt={user.suspendedAt || "-"} | suspendedUntil={user.suspendedUntil || "-"} | reason={user.suspensionReason || "-"}</small>}
                </td>
                <td>{user.passwordSetAt ? "Défini" : "Invitation en attente"}</td>
                <td><div className="icon-actions">
                  <button title="Modifier" onClick={() => setEditing(user)}><Pencil size={17} /></button>
                  <button title="Envoyer un lien de mot de passe" disabled={!user.isActive} onClick={() => sendReset(user)}><Mail size={17} /></button>
                  <button title={user.isActive ? "Désactiver" : "Activer"} disabled={user.id === currentUser.id} onClick={() => toggle(user)}>
                    {user.isActive ? <UserX size={17} /> : <UserCheck size={17} />}
                  </button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}
      {editing && <div className="modal-backdrop"><form className="modal-panel mini-form" onSubmit={save}>
        <div className="modal-head"><h2>{editing === "new" ? "Nouveau compte" : "Modifier le compte"}</h2><button type="button" onClick={() => setEditing(null)}><X size={18} /></button></div>
        <label>Nom<input name="name" defaultValue={editing === "new" ? "" : editing.name} required /></label>
        <label>Courriel<input name="email" type="email" defaultValue={editing === "new" ? "" : editing.email} required /></label>
        <label>Rôle<select name="role" defaultValue={editing === "new" ? "AGENT" : editing.role}><option value="AGENT">Agent</option><option value="SUPERVISOR">Superviseur</option><option value="ADMIN">Administrateur</option></select></label>
        {error && <p className="error">{error}</p>}
        <button className="primary">{editing === "new" ? "Créer et inviter" : "Enregistrer"}</button>
      </form></div>}
    </section>
  );
}

function roleLabel(role: User["role"]) {
  return { AGENT: "Agent", SUPERVISOR: "Superviseur", ADMIN: "Administrateur" }[role];
}

function accountClass(user: User, now: number) {
  if (user.isActive) return "active";
  return user.suspensionReason === "Désactivation administrateur" ? "disabled" : "suspended";
}

function accountLabel(user: User, now: number) {
  if (user.isActive) return "Actif";
  if (user.suspensionReason === "Désactivation administrateur") return "Désactivé";
  if (user.suspendedUntil && new Date(user.suspendedUntil).getTime() <= now) return "Suspendu";
  if (user.suspendedUntil) return "Suspendu";
  return "Suspendu";
}

function accountHint(user: User, now: number) {
  if (user.isActive) return "";
  if (user.suspensionReason === "Désactivation administrateur") return "Désactivation administrative";
  const until = user.suspendedUntil ? new Date(user.suspendedUntil).getTime() : 0;
  if (until > now) return `Jusqu’au ${new Date(user.suspendedUntil!).toLocaleString("fr-CA")}`;
  if (user.suspensionReason) return `Raison: ${user.suspensionReason}`;
  return "Suspendu jusqu’à nouvel ordre";
}
