import { freshnessLabel } from "@mmi/shared";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { db, type PrintOnce, type SnapshotMeta } from "../lib/db";
import { formatSnapshotTime } from "../lib/format";
import { supabase } from "../lib/supabase";
import { replayQueue } from "../lib/sync";
import { BrandMark } from "../ui/BrandMark";
import { PrintSheet } from "../ui/PrintSheet";

export function AdminShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [meta, setMeta] = useState<SnapshotMeta | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [blocked, setBlocked] = useState(0);
  const [prints, setPrints] = useState<PrintOnce[]>([]);
  const [ready, setReady] = useState(false);

  async function reloadMeta() {
    const [snapshot, pending, attention, readyToPrint] = await Promise.all([
      db.meta.get("snapshot"),
      db.outbox.where("status").anyOf("pending", "sending").count(),
      db.outbox.where("status").equals("needs_attention").count(),
      db.printOnce.toArray(),
    ]);
    setMeta(snapshot ?? null);
    setWaiting(pending);
    setBlocked(attention);
    setPrints(readyToPrint);
  }

  useEffect(() => {
    let cancel = false;
    async function boot() {
      const session = supabase ? (await supabase.auth.getSession()).data.session : null;
      const snapshot = await db.meta.get("snapshot");
      if (!session && !snapshot?.profile) {
        navigate("/admin/entrar");
        return;
      }
      if (!cancel) {
        await reloadMeta();
        setReady(true);
      }
      if (session && navigator.onLine) {
        await replayQueue().catch(() => undefined);
        if (!cancel) await reloadMeta();
      }
    }
    void boot();
    const onOnline = () => {
      void replayQueue().finally(reloadMeta);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("mmi-desk", onOnline);
    return () => {
      cancel = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("mmi-desk", onOnline);
    };
  }, [navigate]);

  if (!ready) return <p className="admin-main">Cargando…</p>;

  const when = meta?.downloadedAt ? formatSnapshotTime(meta.downloadedAt) : "sin copia todavía";
  const queued = waiting + blocked;

  return (
    <div className="admin-shell">
      <header className="admin-bar no-print">
        <div className="admin-brand">
          <span className="admin-brand-mark">
            <BrandMark size="admin" />
          </span>
          <span className="admin-title">MMI Registro</span>
        </div>
        <div className="admin-status">
          <span>{meta?.downloadedAt ? freshnessLabel(when) : "Sin copia descargada"}</span>
          {queued > 0 ? (
            <span className="queue-pill">
              {queued === 1 ? "1 en espera" : `${queued} en espera`}
            </span>
          ) : null}
        </div>
      </header>
      <nav className="admin-nav no-print" aria-label="Registro">
        <NavLink to="/admin" end className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}>
          Buscar
        </NavLink>
        <NavLink to="/admin/registrar" className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}>
          Registrar
        </NavLink>
        <NavLink to="/admin/dias" className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}>
          Días
        </NavLink>
        {meta?.profile?.is_super_admin ? (
          <NavLink to="/admin/permisos" className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}>
            Permisos
          </NavLink>
        ) : null}
        <NavLink to="/admin/pendientes" className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}>
          Pendientes{queued > 0 ? ` (${queued})` : ""}
        </NavLink>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            void (async () => {
              const stored = await db.outbox.count();
              if (stored > 0 && !window.confirm("Hay acciones sin enviar. ¿Desea borrarlas de este dispositivo?")) return;
              await supabase?.auth.signOut();
              await db.delete();
              navigate("/admin/entrar");
            })();
          }}
        >
          Salir
        </button>
      </nav>
      {blocked > 0 ? (
        <p className="banner no-print">
          Hay una acción que el servidor no aceptó. <NavLink to="/admin/pendientes">Revísela</NavLink>.
        </p>
      ) : null}
      {prints.map((item) => (
        <PrintSheet
          key={item.idempotencyKey}
          variant="registration"
          patientName={item.patientName}
          cedula={item.cedula}
          serviceDate={item.serviceDate}
          ticketNumber={item.ticketNumber}
          secretCode={item.secretCode}
          actions={
            <>
              <button className="primary" type="button" onClick={() => window.print()}>
                Imprimir ahora
              </button>
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  void db.printOnce.delete(item.idempotencyKey).then(reloadMeta);
                }}
              >
                Ya imprimí, borrar código de este dispositivo
              </button>
            </>
          }
        />
      ))}
      <div className="admin-main">{children}</div>
    </div>
  );
}

export function useDeskData() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const onChange = () => setVersion((value) => value + 1);
    const timer = window.setInterval(onChange, 2000);
    window.addEventListener("mmi-desk", onChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("mmi-desk", onChange);
    };
  }, []);
  return version;
}
