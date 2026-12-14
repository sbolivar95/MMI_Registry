import { ACTION_LABELS, COPY, classifyRpcFailure, emailCopySent, formatSecretCode, nextReplayStep, normalizeComplement, normalizeIdentifierValue, placesLeft, snapshotMiss } from "@mmi/shared";
import { describe, expect, it } from "vitest";

describe("registry rules", () => {
  it("normalizes a cédula without inventing a digit pattern", () => {
    expect(normalizeIdentifierValue(" 12 345 ")).toBe("12345");
    expect(normalizeComplement(" 1a ")).toBe("1A");
  });

  it("formats the secret code in three groups", () => {
    expect(formatSecretCode("4K7MQ29P3")).toBe("4K7-MQ2-9P3");
  });

  it("keeps the patient offline sentence exact", () => {
    expect(COPY.patientOffline).toBe(
      "Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.",
    );
  });

  it("stops the queue at the first rejected call", () => {
    const step = nextReplayStep(
      [
        { idempotencyKey: "done", status: "synced" },
        { idempotencyKey: "bad", status: "needs_attention" },
        { idempotencyKey: "later", status: "pending" },
      ],
      true,
    );
    expect(step).toEqual({ type: "wait", idempotencyKey: "bad" });
  });

  it("downloads only after every saved call has synced", () => {
    expect(nextReplayStep([{ idempotencyKey: "done", status: "synced" }], true)).toEqual({ type: "download" });
    expect(nextReplayStep([], true)).toEqual({ type: "idle" });
  });

  it("does not replay without a staff session", () => {
    expect(nextReplayStep([{ idempotencyKey: "a", status: "pending" }], false).type).toBe("refresh_failed");
  });

  it("treats a business rejection differently from a dropped connection", () => {
    expect(classifyRpcFailure({ network: true })).toBe("retry");
    expect(classifyRpcFailure({ network: false, status: 503 })).toBe("retry");
    expect(classifyRpcFailure({ network: false, status: 400, body: '{"code":"day_full"}' })).toBe("attention");
  });

  it("says how many places remain", () => {
    expect(placesLeft(1)).toBe("Queda 1 lugar.");
    expect(placesLeft(4)).toBe("Quedan 4 lugares.");
    expect(snapshotMiss("11 de diciembre, 09:40")).toContain("11 de diciembre, 09:40");
    expect(emailCopySent("ana@example.com")).toBe("También enviamos una copia a ana@example.com.");
    expect(ACTION_LABELS.register_patient).toBe("Registrar paciente");
  });
});
