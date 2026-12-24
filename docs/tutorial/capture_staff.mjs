import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve("docs/tutorial/frames-staff");
const BASE = "http://localhost:5173";

const chart = (extra = {}) => ({
  birth_date: "1962-04-18",
  has_disability: false,
  disability_detail: "",
  address: "Av. Ejemplo 123, La Paz",
  occupation: "Comerciante",
  has_glasses: true,
  gender: "F",
  phone_primary: "70000000",
  phone_secondary: "",
  has_allergies: false,
  allergy_detail: "",
  problem_poor_vision_far: true,
  problem_poor_vision_near: false,
  problem_blindness: false,
  problem_pain: false,
  history_eye_surgery: false,
  history_eye_injury: false,
  history_cataracts: true,
  history_glaucoma: false,
  history_diabetes: false,
  history_high_blood_pressure: false,
  history_other: "",
  ...extra,
});

async function seed(page) {
  await page.evaluate(async (payload) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("mmi-registry");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
    const names = [...db.objectStoreNames];
    await new Promise((resolve, reject) => {
      const tx = db.transaction(names, "readwrite");
      names.forEach((name) => tx.objectStore(name).clear());
      tx.objectStore("meta").put(payload.meta);
      tx.objectStore("events").put(payload.event);
      payload.days.forEach((row) => tx.objectStore("days").put(row));
      payload.patients.forEach((row) => tx.objectStore("patients").put(row));
      payload.registrations.forEach((row) => tx.objectStore("registrations").put(row));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, {
    meta: {
      id: "snapshot",
      downloadedAt: "2026-12-23T15:30:00.000Z",
      deviceId: "tutorial-device",
      localSequence: 0,
      profile: {
        id: "tutorial-staff",
        email: "personal@mmi.example",
        display_name: "Personal de ejemplo",
        is_super_admin: true,
        permissions: ["days.manage", "capacity.manage", "patients.register", "patients.search", "patients.print"],
      },
    },
    event: {
      id: "evt-2027",
      name: "MMI 2027",
      start_date: "2027-01-09",
      end_date: "2027-01-16",
      registration_end_date: "2027-01-11",
      registration_dates: ["2027-01-09", "2027-01-10", "2027-01-11"],
      default_capacity: 250,
      local: false,
      localKey: null,
    },
    days: [
      { id: "day-a", event_id: "evt-2027", service_date: "2027-01-09", capacity: 250, status: "open", local: false, localKey: null },
      { id: "day-b", event_id: "evt-2027", service_date: "2027-01-10", capacity: 250, status: "open", local: false, localKey: null },
      { id: "day-c", event_id: "evt-2027", service_date: "2027-01-11", capacity: 250, status: "open", local: false, localKey: null },
    ],
    patients: [
      { id: "pat-maria", given_names: "María", first_surname: "Ejemplo", second_surname: "Quispe", identifier_type: "cedula", identifier_value: "00000001", identifier_complement: "", email: null, chart: chart(), local: false, localKey: null },
      { id: "pat-jose", given_names: "José", first_surname: "Demo", second_surname: "Mamani", identifier_type: "none", identifier_value: "none", identifier_complement: "", email: null, chart: chart({ birth_date: "1955-08-02", gender: "M", occupation: "Agricultor", has_glasses: false, problem_poor_vision_far: false, problem_poor_vision_near: true, history_cataracts: false, history_diabetes: true }), local: false, localKey: null },
      { id: "pat-ana", given_names: "Ana", first_surname: "Prueba", second_surname: "Flores", identifier_type: "cedula", identifier_value: "00000002", identifier_complement: "", email: null, chart: chart({ birth_date: "1970-01-15", occupation: "Docente", history_cataracts: false }), local: false, localKey: null },
      { id: "pat-luis", given_names: "Luis", first_surname: "Ejemplo", second_surname: "Rojas", identifier_type: "cedula", identifier_value: "00000003", identifier_complement: "", email: null, chart: chart({ birth_date: "1968-11-03", gender: "M", occupation: "Chofer" }), local: false, localKey: null },
    ],
    registrations: [
      { id: "reg-maria", patient_id: "pat-maria", service_day_id: "day-a", event_id: "evt-2027", status: "active", ticket_number: 1, list_letter: "A", list_number: 1, version: 1, source: "patient", visit_reason: "", attended_at: null, provisional_ref: null, local: false, localKey: null },
      { id: "reg-jose", patient_id: "pat-jose", service_day_id: "day-b", event_id: "evt-2027", status: "active", ticket_number: 2, list_letter: "B", list_number: 1, version: 1, source: "staff", visit_reason: "", attended_at: null, provisional_ref: null, local: false, localKey: null },
      { id: "reg-luis", patient_id: "pat-luis", service_day_id: null, event_id: "evt-2027", status: "active", ticket_number: 3, list_letter: "A", list_number: 2, version: 1, source: "staff", visit_reason: "", attended_at: null, provisional_ref: null, local: false, localKey: null },
    ],
  });
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(15000);

  await page.goto(`${BASE}/admin/entrar`, { waitUntil: "networkidle" });
  await shot(page, "staff-01-entrar.png");

  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await seed(page);
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await page.getByText("María Ejemplo Quispe").waitFor();
  await shot(page, "staff-02-buscar.png");

  await page.getByRole("link", { name: "Eventos" }).click();
  await page.getByRole("heading", { name: "Eventos y cupos" }).waitFor();
  await page.getByLabel("Nombre del evento").fill("MMI 2027");
  await page.getByLabel("Fecha de inicio").fill("2027-01-09");
  await page.getByLabel("Fecha de fin").fill("2027-01-16");
  await page.locator('input[name="default_capacity"]').fill("250");
  await page.getByRole("button", { name: "Marcar todos" }).waitFor();
  await page.getByRole("button", { name: "Quitar todos" }).click();
  await page.getByLabel("sábado, 9 de enero de 2027").check();
  await page.getByLabel("domingo, 10 de enero de 2027").check();
  await page.getByLabel("lunes, 11 de enero de 2027").check();
  await shot(page, "staff-03-crear-evento.png");

  await page.getByRole("link", { name: "Abrir", exact: true }).click();
  await page.getByRole("heading", { name: "MMI 2027" }).waitFor();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector(".admin-main")?.scrollTo(0, 0);
  });
  await page.getByRole("heading", { name: "MMI 2027" }).evaluate((node) => {
    node.scrollIntoView({ block: "start" });
    const main = document.querySelector(".admin-main");
    if (main) main.scrollTop = Math.max(0, main.scrollTop - 28);
  });
  await shot(page, "staff-04-evento.png");
  await page.getByRole("heading", { name: "Lista del evento" }).evaluate((node) => {
    node.scrollIntoView({ block: "start" });
  });
  await shot(page, "staff-05-lista-evento.png");

  await page.getByRole("link", { name: "Registrar" }).click();
  await page.getByText("¿El paciente ya vino antes?").waitFor();
  await shot(page, "staff-06-registrar.png");

  await page.getByRole("button", { name: "No, es la primera vez" }).click();
  await page.getByRole("heading", { name: "Registrar paciente" }).waitFor();
  await page.getByRole("button", { name: "Abrir días" }).scrollIntoViewIfNeeded();
  await shot(page, "staff-07-ficha-registro.png");
  await page.getByRole("button", { name: "Abrir días" }).click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "staff-08-abrir-dias.png");
  await page.getByRole("dialog").getByRole("button", { name: "Volver" }).click();

  await page.getByRole("button", { name: "Volver" }).click();
  await page.getByRole("button", { name: "Sí, ya vino antes" }).click();
  await page.getByText("María Ejemplo Quispe").waitFor();
  await shot(page, "staff-09-registrar-retorno.png");

  await page.goto(`${BASE}/admin/paciente/pat-maria`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "María Ejemplo Quispe" }).waitFor();
  await page.getByRole("button", { name: "Imprimir hoja" }).scrollIntoViewIfNeeded();
  await shot(page, "staff-10-ficha.png");
  await page.getByRole("heading", { name: "Visita" }).scrollIntoViewIfNeeded();
  await shot(page, "staff-11-visita.png");

  await page.goto(`${BASE}/admin/paciente/pat-luis`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Luis Ejemplo Rojas" }).waitFor();
  await page.getByRole("heading", { name: "Asignar día" }).scrollIntoViewIfNeeded();
  await shot(page, "staff-12-asignar-dia.png");

  await page.getByRole("link", { name: "Pendientes" }).click();
  await page.getByRole("heading", { name: "Acciones guardadas en este dispositivo" }).waitFor();
  await shot(page, "staff-13-pendientes.png");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
