import { useEffect, useState } from "react";
import { db, type OutboxItem } from "../lib/db";
import { discardOutboxItem, replayQueue, retryOutboxItem } from "../lib/sync";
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
        <article className="banner" key={item.idempotencyKey}>
          <p>{item.rpcName} · {item.status}</p>
          {item.lastError ? <p>{item.lastError}</p> : null}
          {item.status === "needs_attention" ? (
            <div className="row">
              <button className="secondary" type="button" onClick={() => void retryOutboxItem(item.idempotencyKey).then(load)}>
                Reintentar
              </button>
              <button className="secondary" type="button" onClick={() => void discardOutboxItem(item.idempotencyKey).then(load)}>
                Descartar
              </button>
            </div>
          ) : null}
        </article>
      ))}
    </section>
  );
}
