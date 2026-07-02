import { FormEvent, useState } from "react";
import { KeyRound } from "lucide-react";
import { api } from "../lib/api";

export function ResetPassword({ token, onDone }: { token: string; onDone: () => void }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") || "");
    if (password !== data.get("confirmation")) return setError("Les mots de passe ne correspondent pas.");
    setError("");
    try {
      await api("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
      setMessage("Mot de passe défini. Vous pouvez maintenant vous connecter.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lien invalide");
    }
  }

  return (
    <main className="login-page">
      <form className="login-panel" onSubmit={submit}>
        <div className="brand login-brand"><KeyRound size={30} /><div><strong>Nouveau mot de passe</strong><span>Sécurité Terrain</span></div></div>
        {message ? <><p className="success">{message}</p><button type="button" onClick={onDone}>Retour à la connexion</button></> : <>
          <label>Mot de passe<input name="password" type="password" minLength={8} required /></label>
          <label>Confirmation<input name="confirmation" type="password" minLength={8} required /></label>
          {error && <p className="error">{error}</p>}
          <button type="submit">Définir le mot de passe</button>
          <button type="button" className="text-button" onClick={onDone}>Annuler</button>
        </>}
      </form>
    </main>
  );
}
