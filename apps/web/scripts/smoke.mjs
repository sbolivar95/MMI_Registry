import { chromium } from "playwright-core";

const base = process.env.SMOKE_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/local/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
const failures = [];

await page.goto(base + "/", { waitUntil: "networkidle" });
if (!(await page.getByRole("img", { name: "Medical Ministry International" }).count())) {
  failures.push("missing MMI logo");
}
for (const name of ["Crear un registro", "Ya me registré"]) {
  if (!(await page.getByRole("link", { name }).count())) failures.push(`missing link ${name}`);
}
await page.getByRole("link", { name: "Crear un registro" }).click();
await page.getByRole("heading", { name: "Cree su registro" }).waitFor();
if (!(await page.getByText("Paso 1 de 2").count())) failures.push("missing step");

await page.context().setOffline(true);
await page.goto(base + "/", { waitUntil: "domcontentloaded" });
const offline = "Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.";
if (!(await page.getByText(offline).count())) failures.push("missing offline message");

await page.context().setOffline(false);
await page.goto(base + "/admin/entrar", { waitUntil: "networkidle" });
if (!(await page.getByRole("heading", { name: "Entrar al registro" }).count())) failures.push("missing admin login");
if (!(await page.getByLabel("Correo").count())) failures.push("missing email field");
if (!(await page.getByRole("img", { name: "Medical Ministry International" }).count())) {
  failures.push("missing admin login logo");
}

await browser.close();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("smoke ok");
