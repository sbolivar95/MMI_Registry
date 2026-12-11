import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ensureDevice } from "../lib/db";
import { supabase, isConfigured } from "../lib/supabase";
import { refreshSnapshot } from "../lib/sync";

export function LoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (!navigator.onLine) {
      setError("Para entrar la primera vez se necesita internet.");
      return;
    }
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    if (signInError) {
      setError("No pudimos entrar. Revise el correo y la contraseña.");
      setPending(false);
      return;
    }
    await ensureDevice();
    await refreshSnapshot().catch(() => undefined);
    navigate("/admin");
  }

  return (
    <main className="admin-shell">
      <form className="narrow stack" onSubmit={onSubmit}>
        <h1>Entrar al registro</h1>
        {!isConfigured ? <p className="error">Falta la configuración de Supabase en este dispositivo.</p> : null}
        {!navigator.onLine ? <p className="error">Para entrar la primera vez se necesita internet.</p> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
        <label>
          Correo
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="primary" type="submit" disabled={pending || !isConfigured}>
          Entrar
        </button>
      </form>
    </main>
  );
}
