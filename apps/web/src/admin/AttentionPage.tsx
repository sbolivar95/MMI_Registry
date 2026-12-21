import { actionLabel, COPY } from "@mmi/shared";
import { useEffect, useState } from "react";
import { db, type OutboxItem } from "../lib/db";
import { discardOutboxItem, replayQueue, retryOutboxItem } from "../lib/sync";
import { ConfirmDangerDialog } from "../ui/Dialog";
import { AdminShell } from "./AdminShell";

export function AttentionPage() {
  return (
    <AdminShell>
      <Queue />
    </AdminShell>
  );
}

function Queue() {
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [pendingDiscard, setPendingDiscard] = useState<string | null>(null);

  async function load() {
    setItems(await db.outbox.orderBy("createdAt").toArray());
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="stack">
      <h1>Acciones guardadas en este dispositivo</h1>
      <button className="primary" type="button" onClick={() => void replayQueue().then(load)}>
        Enviar ahora
      </button>
      {items.length === 0 ? <p>No hay acciones pendientes.</p> : null}
      {items.map((item) => (
        <article className={item.status === "needs_attention" ? "notice notice-error" : "desk-card"} key={item.idempotencyKey}>
          <p>
            <strong>{actionLabel(item.rpcName)}</strong> · {statusLabel(item.status)}
          </p>
          {item.lastError ? <p>{item.lastError}</p> : null}
          {item.status === "needs_attention" ? (
            <div className="row">
              <button className="secondary" type="button" onClick={() => void retryOutboxItem(item.idempotencyKey).then(load)}>
                Reintentar
              </button>
              <button className="secondary" type="button" onClick={() => setPendingDiscard(item.idempotencyKey)}>
                Descartar
              </button>
            </div>
          ) : null}
        </article>
      ))}
      {pendingDiscard ? (
        <ConfirmDangerDialog
          title="Descartar esta acción"
          body={COPY.discardCallBody}
          checkboxLabel={COPY.confirmDiscardCall}
          confirmLabel="Descartar"
          onClose={() => setPendingDiscard(null)}
          onConfirm={() => {
            const key = pendingDiscard;
            setPendingDiscard(null);
            void discardOutboxItem(key).then(load);
          }}
        />
      ) : null}
    </section>
  );
}

function statusLabel(status: OutboxItem["status"]) {
  if (status === "needs_attention") return "necesita revisión";
  if (status === "pending") return "en espera";
  if (status === "sending") return "enviando";
  return "enviada";
}
