import { classifyRpcFailure, type QueuedRpcName, type RpcFailureKind } from "@mmi/shared";
import { requireClient } from "./supabase";

export class RpcError extends Error {
  kind: RpcFailureKind;
  code: string | null;

  constructor(message: string, kind: RpcFailureKind, code: string | null) {
    super(message);
    this.kind = kind;
    this.code = code;
  }
}

function readCode(body: string): string | null {
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1)) as { code?: string; message?: string };
    return parsed.code ?? null;
  } catch {
    return null;
  }
}

function readMessage(body: string, fallback: string): string {
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end < start) return fallback;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1)) as { message?: string };
    return parsed.message || fallback;
  } catch {
    return fallback;
  }
}

export async function callRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const client = requireClient();
  const { data, error } = await client.rpc(name, args);
  if (!error) return data as T;

  const body = `${error.message} ${JSON.stringify(error)}`;
  const network = error.message.toLowerCase().includes("fetch") || error.message.toLowerCase().includes("network");
  const status = "status" in error && typeof error.status === "number" ? error.status : undefined;
  const kind = classifyRpcFailure({ network, status, body });
  throw new RpcError(readMessage(body, "No se pudo completar la acción."), kind, readCode(body));
}

export function isQueuedName(name: string): name is QueuedRpcName {
  return [
    "register_patient",
    "cancel_registration",
    "reissue_secret_code",
    "open_service_day",
    "close_service_day",
    "set_capacity",
    "record_patient_view",
  ].includes(name);
}
