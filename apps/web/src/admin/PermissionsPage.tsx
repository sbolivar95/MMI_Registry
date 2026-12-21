import { COPY, PERMISSION_KEYS, PERMISSION_LABELS, type PermissionKey } from "@mmi/shared";
import { useEffect, useState, type FormEvent, type ReactNode, type SVGProps } from "react";
import { callRpc, RpcError } from "../lib/rpc";
import { requireClient } from "../lib/supabase";
import { ConfirmDangerDialog, Dialog } from "../ui/Dialog";
import { Notice } from "../ui/Notice";
import { AdminShell, ForbiddenNotice, useStaff } from "./AdminShell";

type StaffRow = {
  id: string;
  email: string;
  display_name: string;
  is_super_admin: boolean;
  disabled_at: string | null;
  permissions: PermissionKey[];
};

type DialogKind = "permissions" | "password" | "disable" | "enable" | "delete";

type OpenDialog = {
  kind: DialogKind;
  person: StaffRow;
};

export function PermissionsPage() {
  return (
    <AdminShell>
      <SuperAdminOnly>
        <Permissions />
      </SuperAdminOnly>
    </AdminShell>
  );
}

function SuperAdminOnly({ children }: { children: ReactNode }) {
  const { profile } = useStaff();
  if (!profile?.is_super_admin) return <ForbiddenNotice />;
  return children;
}

function Permissions() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const online = navigator.onLine;

  async function load() {
    const rows = await callRpc<StaffRow[]>("list_staff", {});
    setStaff(rows);
  }

  useEffect(() => {
    if (!online) return;
    void load().catch((caught) => setError(caught instanceof RpcError ? caught.message : "No se pudo cargar el personal."));
  }, [online]);

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const client = requireClient();
    setCreating(true);
    try {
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
      formElement.reset();
      setError(null);
      try {
        await load();
      } catch {
        setError("El usuario se creó, pero no se pudo actualizar la lista.");
      }
    } catch {
      setError("No se pudo crear el usuario. Revise la conexión e inténtelo de nuevo.");
    } finally {
      setCreating(false);
    }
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
        <button className="primary" type="submit" disabled={creating}>
          {creating ? "Creando…" : "Crear usuario"}
        </button>
      </form>
      {staff.map((person) => (
        <article key={person.id} className="desk-card stack">
          <div className="staff-card-head">
            <div>
              <h2>{person.display_name}</h2>
              <p className="muted">
                {person.email}
                {person.is_super_admin ? " · super admin" : ""}
                {person.disabled_at ? " · Deshabilitado" : ""}
              </p>
            </div>
            <div className="staff-actions">
              {person.is_super_admin ? null : (
                <ActionButton
                  icon="permissions"
                  label="Permisos"
                  onClick={() => setDialog({ kind: "permissions", person })}
                />
              )}
              <ActionButton
                icon="password"
                label="Contraseña"
                onClick={() => setDialog({ kind: "password", person })}
              />
              {person.is_super_admin ? null : (
                <ActionButton
                  icon={person.disabled_at ? "enable" : "disable"}
                  label={person.disabled_at ? "Habilitar" : "Deshabilitar"}
                  onClick={() => setDialog({ kind: person.disabled_at ? "enable" : "disable", person })}
                />
              )}
              {person.is_super_admin ? null : (
                <ActionButton
                  icon="delete"
                  label="Eliminar"
                  tone="danger"
                  onClick={() => setDialog({ kind: "delete", person })}
                />
              )}
            </div>
          </div>
        </article>
      ))}
      {dialog?.kind === "permissions" ? (
        <PermissionsDialog
          person={dialog.person}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await load();
          }}
          onError={setError}
        />
      ) : null}
      {dialog?.kind === "password" ? (
        <PasswordDialog
          person={dialog.person}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setError(null);
          }}
        />
      ) : null}
      {dialog?.kind === "disable" || dialog?.kind === "enable" || dialog?.kind === "delete" ? (
        <ConfirmDialog
          person={dialog.person}
          kind={dialog.kind}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await load();
          }}
        />
      ) : null}
    </section>
  );
}

function PermissionsDialog({
  person,
  onClose,
  onSaved,
  onError,
}: {
  person: StaffRow;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [selected, setSelected] = useState<PermissionKey[]>(person.permissions);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setDialogError(null);
    try {
      for (const key of PERMISSION_KEYS) {
        const had = person.permissions.includes(key);
        const wants = selected.includes(key);
        if (had === wants) continue;
        await callRpc(wants ? "grant_permission" : "revoke_permission", {
          target_user: person.id,
          permission_key: key,
        });
      }
      await onSaved();
    } catch (caught) {
      const message = caught instanceof RpcError ? caught.message : "No se pudieron guardar los permisos.";
      setDialogError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog title={`Permisos de ${person.display_name}`} onClose={onClose}>
      <form className="stack" onSubmit={(event) => void save(event)}>
        {dialogError ? <Notice>{dialogError}</Notice> : null}
        <ul className="permission-list">
          {PERMISSION_KEYS.map((key) => (
            <li key={key}>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={selected.includes(key)}
                  onChange={(event) => {
                    setSelected((current) =>
                      event.target.checked ? [...current, key] : current.filter((item) => item !== key),
                    );
                  }}
                />
                {PERMISSION_LABELS[key]}
              </label>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button className="secondary" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" type="submit" disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function PasswordDialog({
  person,
  onClose,
  onSaved,
}: {
  person: StaffRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    if (password.length < 8) {
      setDialogError("Escriba una contraseña de al menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setDialogError("Las contraseñas no coinciden.");
      return;
    }
    setSaving(true);
    setDialogError(null);
    try {
      await callManageStaff({ action: "set_password", user_id: person.id, password });
      onSaved();
    } catch (caught) {
      setDialogError(caught instanceof Error ? caught.message : "No se pudo cambiar la contraseña.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog title={`Contraseña de ${person.display_name}`} onClose={onClose}>
      <form className="stack" onSubmit={(event) => void save(event)}>
        {dialogError ? <Notice>{dialogError}</Notice> : null}
        <label>
          Nueva contraseña
          <input name="password" type="password" minLength={8} required autoComplete="new-password" />
        </label>
        <label>
          Confirmar contraseña
          <input name="confirm" type="password" minLength={8} required autoComplete="new-password" />
        </label>
        <div className="dialog-actions">
          <button className="secondary" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" type="submit" disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({
  person,
  kind,
  onClose,
  onSaved,
}: {
  person: StaffRow;
  kind: "disable" | "enable" | "delete";
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const copy = {
    disable: {
      title: `Deshabilitar a ${person.display_name}`,
      body: "No podrá entrar hasta que lo habilite de nuevo.",
      action: "Deshabilitar",
    },
    enable: {
      title: `Habilitar a ${person.display_name}`,
      body: "Podrá entrar otra vez con su correo y contraseña.",
      action: "Habilitar",
    },
    delete: {
      title: `Eliminar a ${person.display_name}`,
      body: "Esta acción no se puede deshacer. Se borra la cuenta y el perfil.",
      action: "Eliminar",
    },
  }[kind];

  async function confirm() {
    setSaving(true);
    setDialogError(null);
    try {
      await callManageStaff({ action: kind, user_id: person.id });
      await onSaved();
    } catch (caught) {
      setDialogError(caught instanceof Error ? caught.message : "No se pudo completar la acción.");
    } finally {
      setSaving(false);
    }
  }

  if (kind === "enable") {
    return (
      <Dialog title={copy.title} onClose={onClose}>
        <div className="stack">
          {dialogError ? <Notice>{dialogError}</Notice> : null}
          <p>{copy.body}</p>
          <div className="dialog-actions">
            <button className="secondary" type="button" onClick={onClose}>
              Volver
            </button>
            <button className="primary" type="button" disabled={saving} onClick={() => void confirm()}>
              {saving ? "Guardando…" : copy.action}
            </button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <ConfirmDangerDialog
      title={copy.title}
      body={copy.body}
      checkboxLabel={kind === "delete" ? COPY.confirmDeleteAccount : COPY.confirmDisableAccount}
      confirmLabel={copy.action}
      busy={saving}
      error={dialogError}
      onClose={onClose}
      onConfirm={() => void confirm()}
    />
  );
}

async function callManageStaff(body: Record<string, string>) {
  const client = requireClient();
  const { data } = await client.auth.getSession();
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/manage-staff-user`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = (await response.json()) as { message?: string };
    throw new Error(payload.message ?? "No se pudo completar la acción.");
  }
}

function ActionButton({
  icon,
  label,
  tone,
  onClick,
}: {
  icon: "permissions" | "password" | "disable" | "enable" | "delete";
  label: string;
  tone?: "danger";
  onClick: () => void;
}) {
  return (
    <button className={tone === "danger" ? "secondary staff-action is-danger" : "secondary staff-action"} type="button" onClick={onClick}>
      <ActionIcon name={icon} />
      {label}
    </button>
  );
}

function ActionIcon({ name }: { name: "permissions" | "password" | "disable" | "enable" | "delete" }) {
  const common: SVGProps<SVGSVGElement> = {
    className: "staff-action-icon",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  if (name === "permissions") {
    return (
      <svg {...common}>
        <circle cx="8" cy="12" r="3" />
        <path d="M11 12h9l-2 2 2 2h-3" />
      </svg>
    );
  }
  if (name === "password") {
    return (
      <svg {...common}>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
    );
  }
  if (name === "disable") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M8 8l8 8" />
      </svg>
    );
  }
  if (name === "enable") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M8.5 12.5 11 15l4.5-5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M5 7h14" />
      <path d="M10 7V5h4v2" />
      <path d="M8 7l.8 12h6.4L16 7" />
    </svg>
  );
}
