import { FormEvent, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { api, type Session } from "../lib/api";

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [email, setEmail] = useState("agent@demo.local");
  const [password, setPassword] = useState("password123");
  const [error, setError] = useState("");
  const [forgot, setForgot] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const session = await api<Session>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      localStorage.setItem("token", session.token);
      localStorage.setItem("user", JSON.stringify(session.user));
      onLogin(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion impossible");
    }
  }

  async function requestReset(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = await api<{ message: string }>("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email })
      });
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible");
    }
  }

  return (
    <main className="login-page">
      <form className="login-panel" onSubmit={forgot ? requestReset : submit}>
        <div className="brand login-brand">
          <LockKeyhole size={30} />
          <div>
            <strong>Sécurité Terrain</strong>
            <span>{forgot ? "Réinitialisation du mot de passe" : "Connexion opérationnelle"}</span>
          </div>
        </div>
        <label>
          Courriel
          <input value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        {!forgot && <label>
          Mot de passe
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>}
        {error && <p className="error">{error}</p>}
        {message && <p className="success">{message}</p>}
        <button type="submit">{forgot ? "Envoyer le lien" : "Se connecter"}</button>
        <button type="button" className="text-button" onClick={() => { setForgot(!forgot); setError(""); setMessage(""); }}>
          {forgot ? "Retour à la connexion" : "Mot de passe oublié?"}
        </button>
        {!forgot && <p className="hint">admin@demo.local, supervisor@demo.local ou agent@demo.local / password123</p>}
      </form>
    </main>
  );
}
