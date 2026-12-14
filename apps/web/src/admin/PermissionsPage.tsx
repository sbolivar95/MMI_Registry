import { PERMISSION_KEYS, PERMISSION_LABELS, type PermissionKey } from "@mmi/shared";
import { useEffect, useState, type FormEvent } from "react";
import { callRpc, RpcError } from "../lib/rpc";
import { requireClient } from "../lib/supabase";
import { Notice } from "../ui/Notice";
import { AdminShell } from "./AdminShell";

type StaffRow = {
  id: string;
  email: string;
  display_name: string;
  is_super_admin: boolean;
  permissions: PermissionKey[];
};

export function PermissionsPage() {
  return (
    <AdminShell>
      <Permissions />
    </AdminShell>
  );
}

function Permissions() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const online = navigator.onLine;

  async function load() {
    const rows = await callRpc<StaffRow[]>("list_staff", {});
    setStaff(rows);
  }

  useEffect(() => {
    if (!online) return;
    void load().catch((caught) => setError(caught instanceof RpcError ? caught.message : "No se pudo cargar el personal."));
  }, [online]);

  async function toggle(userId: string, key: PermissionKey, enabled: boolean) {
    await callRpc(enabled ? "revoke_permission" : "grant_permission", {
      target_user: userId,
      permission_key: key,
    });
    await load();
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const client = requireClient();
    const { data } = await client.auth.getSession();
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-staff-user`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "",
      },
      body: JSON.stringify({
        email: form.get("email"),
        password: form.get("password"),
        display_name: form.get("display_name"),
      }),
    });
    if (!response.ok) {
      const body = (await response.json()) as { message?: string };
      setError(body.message ?? "No se pudo crear el usuario.");
      return;
    }
    event.currentTarget.reset();
    await load();
  }

  if (!online) return <Notice>Crear usuarios y cambiar permisos necesita internet.</Notice>;

  return (
    <section className="stack">
      <h1>Personal y permisos</h1>
      {error ? <Notice>{error}</Notice> : null}
      <form className="desk-card row" onSubmit={(event) => void createUser(event)}>
        <label>
          Nombre
          <input name="display_name" required />
        </label>
        <label>
          Correo
          <input name="email" type="email" required />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" minLength={8} required />
        </label>
        <button className="primary" type="submit">
          Crear usuario
        </button>
      </form>
      {staff.map((person) => (
        <article key={person.id} className="desk-card stack">
          <h2>{person.display_name}</h2>
          <p className="muted">
            {person.email}
            {person.is_super_admin ? " · super admin" : ""}
          </p>
          {person.is_super_admin ? null : (
            <ul className="permission-list">
              {PERMISSION_KEYS.map((key) => {
                const enabled = person.permissions.includes(key);
                return (
                  <li key={key}>
                    <button className="secondary" type="button" onClick={() => void toggle(person.id, key, enabled)}>
                      {enabled ? "Quitar" : "Dar"} {PERMISSION_LABELS[key]}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      ))}
    </section>
  );
}
