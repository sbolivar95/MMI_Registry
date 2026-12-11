export type OutboxStatus = "pending" | "sending" | "synced" | "needs_attention";

export type ReplayStep =
  | { type: "refresh_failed" }
  | { type: "send"; idempotencyKey: string }
  | { type: "wait"; idempotencyKey: string }
  | { type: "download" }
  | { type: "idle" };

export function nextReplayStep(
  items: { idempotencyKey: string; status: OutboxStatus }[],
  sessionReady: boolean,
): ReplayStep {
  if (!sessionReady) return { type: "refresh_failed" };
  const next = items.find((item) => item.status !== "synced");
  if (!next) return items.length === 0 ? { type: "idle" } : { type: "download" };
  if (next.status === "needs_attention") {
    return { type: "wait", idempotencyKey: next.idempotencyKey };
  }
  return { type: "send", idempotencyKey: next.idempotencyKey };
}

export type RpcFailureKind = "retry" | "attention";

export function classifyRpcFailure(input: {
  network: boolean;
  status?: number;
  body?: string;
}): RpcFailureKind {
  if (input.network) return "retry";
  if (input.status !== undefined && input.status >= 500) return "retry";
  if (input.body && input.body.includes('"code"')) return "attention";
  if (input.status !== undefined && input.status >= 400) return "attention";
  return "retry";
}
