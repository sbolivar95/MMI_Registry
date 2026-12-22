import { ACTION_LABELS, COPY, classifyRpcFailure, eventMarkedCount, formatListCode, formatSecretCode, nextReplayStep, normalizeComplement, normalizeIdentifierValue, patientCodeMessage, placesLeft, snapshotMiss, whatsappShareUrl } from "@mmi/shared";
import { describe, expect, it } from "vitest";
import { matchesStaffSearch } from "../lib/search";

describe("registry rules", () => {
  it("normalizes a cédula without inventing a digit pattern", () => {
    expect(normalizeIdentifierValue(" 12 345 ")).toBe("12345");
    expect(normalizeComplement(" 1a ")).toBe("1A");
  });

  it("formats a six-digit secret code in two groups", () => {
    expect(formatSecretCode("482193")).toBe("482-193");
  });

  it("still groups an older nine-character secret code", () => {
    expect(formatSecretCode("4K7MQ29P3")).toBe("4K7-MQ2-9P3");
  });

  it("opens WhatsApp to a Bolivia mobile with the code filled in", () => {
    const message = patientCodeMessage("482-193");
    expect(message).toBe(
      "Su código de registro es 482-193. Puede consultar su día con la cédula. Para cambiar el día necesitará este código.",
    );
    expect(whatsappShareUrl(message, "70000000")).toBe(`https://wa.me/59170000000?text=${encodeURIComponent(message)}`);
    expect(whatsappShareUrl(message, "+591 70000000")).toBe(`https://wa.me/59170000000?text=${encodeURIComponent(message)}`);
    expect(whatsappShareUrl(message, "")).toBe(`https://wa.me/?text=${encodeURIComponent(message)}`);
  });

  it("keeps the patient offline sentence exact", () => {
    expect(COPY.patientOffline).toBe(
      "Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.",
    );
  });

  it("keeps the returning-patient sentences exact", () => {
    expect(COPY.visitPassed).toBe("Ese registro ya pasó. Cree un cupo nuevo para otro día.");
    expect(COPY.identifyMiss).toBe("No pudimos identificar un registro. Pida ayuda en el hospital.");
    expect(COPY.useCedulaStep).toBe("Ya tiene un registro. Vuelva al paso de la cédula.");
    expect(COPY.alreadyHasCupo).toBe("Ya tiene un cupo para este día.");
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
    expect(eventMarkedCount(0, 15)).toBe("Ningún día marcado de 15.");
    expect(eventMarkedCount(1, 15)).toBe("1 día marcado de 15.");
    expect(eventMarkedCount(3, 15)).toBe("3 días marcados de 15.");
    expect(placesLeft(0)).toBe("Cupo en línea completo.");
    expect(placesLeft(1)).toBe("Queda 1 lugar.");
    expect(placesLeft(4)).toBe("Quedan 4 lugares.");
    expect(COPY.onlineCupoHint).toBe("Este cupo limita cuántas personas se registran en línea. El personal puede registrar más.");
    expect(COPY.updateCupo).toBe("Actualizar");
    expect(formatListCode("A", 1)).toBe("A-001");
    expect(formatListCode("B", 12)).toBe("B-012");
    expect(snapshotMiss("11 de diciembre, 09:40")).toContain("11 de diciembre, 09:40");
    expect(ACTION_LABELS.create_event).toBe("Crear evento");
    expect(ACTION_LABELS.register_patient).toBe("Registrar paciente");
    expect(ACTION_LABELS.assign_visit_day).toBe("Asignar día");
    expect(ACTION_LABELS.book_follow_up).toBe("Agendar siguiente cita");
    expect(ACTION_LABELS.mark_attended).toBe("Ya fue atendido");
    expect(ACTION_LABELS.staff_change_registration_day).toBe("Cambiar el día");
    expect(ACTION_LABELS.cancel_registration).toBe("Cancelar cupo");
    expect(COPY.cancelCupo).toBe("Cancelar cupo");
    expect(COPY.nextVisit).toBe("Siguiente cita");
    expect(COPY.visitSheet).toBe("Visita");
    expect(COPY.bookFollowUp).toBe("Agendar siguiente cita");
    expect(COPY.markAttended).toBe("Ya fue atendido");
    expect(COPY.visitReason).toBe("Motivo");
    expect(COPY.followUpHint).toBe("El cupo actual se mantiene. Elija cualquier día posterior en el calendario.");
    expect(COPY.followUpPast).toBe("Elija un día que no haya pasado.");
  });

  it("finds a stored patient by cédula, name, or list code", () => {
    const person = {
      given_names: "Prueba Busqueda",
      first_surname: "Registro",
      identifier_value: "9090902",
      identifier_complement: "",
      list_code: "A-004",
    };
    expect(matchesStaffSearch(person, "9090902")).toBe(true);
    expect(matchesStaffSearch(person, "Busqueda")).toBe(true);
    expect(matchesStaffSearch(person, "A-004")).toBe(true);
    expect(matchesStaffSearch(person, "otra")).toBe(false);
  });
});
