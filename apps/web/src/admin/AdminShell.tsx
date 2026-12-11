import { freshnessLabel } from "@mmi/shared";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { db, type PrintOnce, type SnapshotMeta } from "../lib/db";
import { formatCivilDate, formatSnapshotTime } from "../lib/format";
import { COPY } from "@mmi/shared";
import { supabase } from "../lib/supabase";
import { replayQueue } from "../lib/sync";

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

  return (
    <div className="admin-shell">
      <header className="admin-bar no-print">
        <strong>MMI Registro</strong>
        <span>{meta?.downloadedAt ? freshnessLabel(when) : "Sin copia descargada"}</span>
      </header>
      <nav className="admin-nav no-print">
        <Link to="/admin">Buscar</Link>
        <Link to="/admin/registrar">Registrar</Link>
        <Link to="/admin/dias">Días</Link>
        {meta?.profile?.is_super_admin ? <Link to="/admin/permisos">Permisos</Link> : null}
        <Link to="/admin/pendientes">Pendientes {waiting + blocked > 0 ? `(${waiting + blocked})` : ""}</Link>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            void (async () => {
              const queued = await db.outbox.count();
              if (queued > 0 && !window.confirm("Hay acciones sin enviar. ¿Desea borrarlas de este dispositivo?")) return;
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
          Hay una acción que el servidor no aceptó. <Link to="/admin/pendientes">Revísela</Link>.
        </p>
      ) : null}
      {prints.map((item) => (
        <article className="sheet stack" key={item.idempotencyKey}>
          <h1>{item.patientName}</h1>
          <p>Cédula: {item.cedula}</p>
          <p>Día: {item.serviceDate ? formatCivilDate(item.serviceDate) : ""}</p>
          <p>Número: {item.ticketNumber}</p>
          <p className="secret">{item.secretCode}</p>
          <p>{COPY.takePhoto}</p>
          <p>{COPY.staffWillSearch}</p>
          <div className="row no-print">
            <button className="primary" type="button" onClick={() => window.print()}>Imprimir ahora</button>
            <button
              className="secondary"
              type="button"
              onClick={() => {
                void db.printOnce.delete(item.idempotencyKey).then(reloadMeta);
              }}
            >
              Ya imprimí, borrar código de este dispositivo
            </button>
          </div>
        </article>
      ))}
      <div className="admin-main">{children}</div>
    </div>
  );
}

export function useDeskData() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setVersion((value) => value + 1), 2000);
    return () => window.clearInterval(timer);
  }, []);
  return version;
}
