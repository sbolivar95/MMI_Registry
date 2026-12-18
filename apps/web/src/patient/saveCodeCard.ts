export type WelcomeCard = {
  kicker: string;
  day: string;
  code: string;
  notes: string[];
};

const NAVY = "#003B64";
const INK = "#1A1A1A";
const AQUA_SOFT = "#E7F6F9";
const WHITE = "#FFFFFF";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [""];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export function drawWelcomeCard(card: WelcomeCard): HTMLCanvasElement {
  const width = 900;
  const pad = 56;
  const inner = width - pad * 2;
  const canvas = document.createElement("canvas");
  const measure = canvas.getContext("2d");
  if (!measure) throw new Error("No se pudo guardar el código.");

  measure.font = '700 28px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  const kickerLines = wrap(measure, card.kicker, inner);
  measure.font = '700 44px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  const dayLines = wrap(measure, card.day, inner);
  measure.font = '400 28px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  const noteLines = card.notes.flatMap((note) => wrap(measure, note, inner));

  const kickerBlock = kickerLines.length * 40;
  const dayBlock = dayLines.length * 58;
  const codeBox = 132;
  const noteBlock = noteLines.length * 44;
  const height = pad + kickerBlock + 16 + dayBlock + 28 + codeBox + 36 + noteBlock + pad;

  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo guardar el código.");
  ctx.scale(scale, scale);
  ctx.fillStyle = AQUA_SOFT;
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let y = pad;
  ctx.fillStyle = NAVY;
  ctx.font = '700 28px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  for (const line of kickerLines) {
    ctx.fillText(line, width / 2, y);
    y += 40;
  }
  y += 16;
  ctx.font = '700 44px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  for (const line of dayLines) {
    ctx.fillText(line, width / 2, y);
    y += 58;
  }
  y += 28;

  const boxX = pad;
  const boxW = inner;
  roundRect(ctx, boxX, y, boxW, codeBox, 18);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = NAVY;
  ctx.stroke();
  ctx.fillStyle = NAVY;
  ctx.font = '700 64px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  ctx.letterSpacing = "6px";
  ctx.textBaseline = "middle";
  ctx.fillText(card.code, width / 2, y + codeBox / 2);
  ctx.letterSpacing = "0px";
  ctx.textBaseline = "top";
  y += codeBox + 36;

  ctx.fillStyle = INK;
  ctx.font = '400 28px "Atkinson Hyperlegible", "Segoe UI", sans-serif';
  for (const line of noteLines) {
    ctx.fillText(line, width / 2, y);
    y += 44;
  }
  return canvas;
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo guardar el código."));
    }, "image/png");
  });
}

export async function saveWelcomeCard(card: WelcomeCard): Promise<void> {
  if (document.fonts?.ready) await document.fonts.ready;
  const blob = await canvasBlob(drawWelcomeCard(card));
  const file = new File([blob], "codigo-mmi.png", { type: "image/png" });
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  if (canShare && typeof navigator.share === "function") {
    try {
      await navigator.share({ files: [file], title: "Código de registro" });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "codigo-mmi.png";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
