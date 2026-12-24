export type PrintMode = "hoja" | "ficha";

const PAGE_STYLE_ID = "mmi-print-page";
const OFICIO_PAGE = "@page { size: 216mm 330mm; margin: 8mm; }";

function setPrintPageStyle(css: string | null) {
  document.getElementById(PAGE_STYLE_ID)?.remove();
  if (!css) return;
  const style = document.createElement("style");
  style.id = PAGE_STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

export function clearPrintMode() {
  delete document.body.dataset.print;
  setPrintPageStyle(null);
}

export function printWithMode(mode: PrintMode) {
  clearPrintMode();
  document.body.dataset.print = mode;
  if (mode === "ficha") setPrintPageStyle(OFICIO_PAGE);
  const cleanup = () => {
    window.removeEventListener("afterprint", cleanup);
    clearPrintMode();
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}
