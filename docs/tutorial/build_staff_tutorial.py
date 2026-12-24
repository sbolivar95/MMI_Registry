"""Build the staff-only Spanish tutorial with a male Bolivian voice."""

from __future__ import annotations

import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
FRAMES = ROOT / "frames-staff"
WORK = ROOT / "work-staff"
OUT = ROOT / "MMI-Registro-tutorial-personal-es.mp4"
LOGO = ROOT.parent.parent / "apps" / "web" / "public" / "mmi-logo.png"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "es-BO-MarceloNeural"
W, H = 1280, 720
NAVY = (0, 59, 100)
NAVY_DEEP = (0, 44, 84)
AQUA = (97, 196, 215)
PAPER = (244, 250, 252)
WHITE = (255, 255, 255)
MUTED = (74, 92, 104)
FONT_REG = Path(r"C:\Windows\Fonts\segoeui.ttf")
FONT_BOLD = Path(r"C:\Windows\Fonts\segoeuib.ttf")

SCENES = [
    {
        "kind": "title",
        "kicker": "Personal del hospital",
        "title": "Tutorial para el personal",
        "subtitle": "Buscar, registrar, abrir el evento e imprimir la hoja",
        "narration": "Este video es para el personal del hospital. Aquí se busca a cada persona, se registra, se abre el evento y se imprime la hoja. En la computadora se entra por Acceso del personal. En Android se usa la aplicación instalada. En iPhone se usa el mismo sitio en el navegador.",
    },
    {
        "kind": "shot",
        "image": "staff-01-entrar.png",
        "caption": "El personal entra con correo y contraseña",
        "narration": "La primera vez se necesita internet. Escriba su correo y su contraseña, y pulse Entrar. Después el aparato guarda una copia. Si se corta la red, puede seguir trabajando con esa copia.",
    },
    {
        "kind": "shot",
        "image": "staff-02-buscar.png",
        "caption": "El escritorio: Buscar, Registrar y Eventos",
        "narration": "A la izquierda están Buscar, Registrar y Eventos. El super admin también ve Permisos. Abajo aparecen su nombre, Salir, la hora de la copia, Pendientes y Actualizar. Actualizar baja una copia nueva. Pendientes muestra las acciones que todavía no llegaron al servidor.",
    },
    {
        "kind": "shot",
        "image": "staff-03-crear-evento.png",
        "caption": "Crear el evento y marcar los días de registro",
        "narration": "Antes de registrar, abra Eventos y cupos. Escriba el nombre del evento, por ejemplo MMI 2027, la fecha de inicio, la fecha de fin y los cupos por día. Cuando elige el período, aparece el calendario. Marque, una por una, las fechas en las que la gente puede registrarse. El primer día marcado es la letra A, el siguiente la B, y así sigue. Pulse Crear evento. Un evento no puede cruzarse con otro.",
    },
    {
        "kind": "shot",
        "image": "staff-04-evento.png",
        "caption": "Cada día marcado tiene su letra y su cupo",
        "narration": "Al abrir el evento ve cada día marcado con su letra, cuántas personas hay activas y el cupo. Ese cupo limita cuántas personas se registran solas en el sitio del paciente. El personal puede registrar más. Puede cerrar un día, volver a abrirlo, o cambiar el cupo y pulsar Actualizar.",
    },
    {
        "kind": "shot",
        "image": "staff-05-lista-evento.png",
        "caption": "La lista del evento usa códigos como A-001",
        "narration": "Abajo está la lista del evento, con códigos como A-001. Puede filtrar por lista, por día, o buscar por cédula, nombre o código. Un nombre abre la ficha.",
    },
    {
        "kind": "shot",
        "image": "staff-02-buscar.png",
        "caption": "Buscar: cédula, nombre o código de lista",
        "narration": "El día de la atención, empiece en Buscar. La tabla muestra a las personas guardadas, también a quien todavía no tiene día. Escriba la cédula, el nombre o el código de lista. Cada fila muestra la próxima visita que falta atender. Si no hay cupo, dice Sin cupo actual. Pulse Abrir. El personal no necesita el código secreto para ver la ficha.",
    },
    {
        "kind": "shot",
        "image": "staff-06-registrar.png",
        "caption": "Registrar: pregunte si el paciente ya vino",
        "narration": "En Registrar, pregunte si el paciente ya vino antes. Si es la primera vez, complete la misma ficha del pre-registro: datos personales y las preguntas hasta Ha tenido. Si no tiene cédula, marque No tiene cédula.",
    },
    {
        "kind": "shot",
        "image": "staff-07-ficha-registro.png",
        "caption": "El día de visita es opcional",
        "narration": "El día de visita es opcional. Pulse Abrir días, elija un día, o deje Sin día y asígnelo después. Pulse Guardar registro. Si el servidor aceptó el registro, imprima la hoja antes de salir de esa pantalla. Esa hoja lleva el código de lista y el código secreto. El código secreto se muestra una sola vez.",
    },
    {
        "kind": "shot",
        "image": "staff-08-abrir-dias.png",
        "caption": "Abrir días: elija un día o deje Sin día",
        "narration": "Pulse Abrir días, elija un día, o deje Sin día y asígnelo después.",
    },
    {
        "kind": "shot",
        "image": "staff-09-registrar-retorno.png",
        "caption": "Si ya vino, búsquelo en la tabla",
        "narration": "Si ya vino antes, aparece la tabla. Busque por cédula o por nombre y pulse Elegir. Si no hay coincidencia, el escritorio se queda en la búsqueda y dice: No se encontró un paciente con esos datos. Si la persona ya tiene un día de hoy en adelante, el registro se detiene y se abre su expediente. Si el día anterior ya pasó, o todavía no tiene día, puede actualizar la ficha y guardar un día nuevo, o dejarlo para después.",
    },
    {
        "kind": "shot",
        "image": "staff-10-ficha.png",
        "caption": "La ficha imprime la hoja y puede emitir un código nuevo",
        "narration": "La ficha muestra el nombre, la cédula o Sin cédula, y el pre-registro. Imprimir hoja saca una página con esos datos, el código de lista y el día, cuando ya hay día. La hoja de llegada no lleva el código secreto. Si el paciente perdió el código, pulse Nuevo código. Compártalo con el paciente, por ejemplo con Enviar por WhatsApp. Si sale de esa pantalla, el código no vuelve a mostrarse. El código anterior deja de servir.",
    },
    {
        "kind": "shot",
        "image": "staff-12-asignar-dia.png",
        "caption": "Asignar día cuando la persona todavía no tiene cupo",
        "narration": "Si la persona se registró sin día, la visita dice Sin cupo actual. Pulse Asignar día, elija un día abierto y guarde. Ese primer día conserva la ficha y el mismo código secreto.",
    },
    {
        "kind": "shot",
        "image": "staff-11-visita.png",
        "caption": "Visita: atendido, cambiar el día o agendar la siguiente cita",
        "narration": "En Visita, Ya fue atendido marca la llegada, aunque la fecha todavía no haya llegado. Esa marca no libera el lugar. Después de marcarla, ya no se cambia ni se cancela ese cupo. Cambiar el día abre los días abiertos del evento. Cancelar cupo pide confirmar: Confirmo que quiero cancelar este cupo. El lugar queda libre. Agendar siguiente cita guarda un día posterior y un motivo corto, por ejemplo cirugía, control o post-operatorio. La visita actual se mantiene. Se agenda una siguiente cita a la vez.",
    },
    {
        "kind": "shot",
        "image": "staff-13-pendientes.png",
        "caption": "Sin red, las acciones quedan en Pendientes",
        "narration": "Si no hay internet, busque, registre, asigne el día e imprima con la copia de este aparato. Cada acción queda en Pendientes. Cuando vuelve la red, se envían en orden y luego se baja una copia nueva. Si el servidor rechaza una acción, Pendientes muestra el motivo. Corrija esa acción o descártela. Una hoja impresa antes de que el servidor acepte el registro sale marcada como provisional, sin código secreto. Cuando llegue la respuesta, vuelva a imprimir la hoja confirmada.",
    },
    {
        "kind": "title",
        "kicker": "Solo el super admin",
        "title": "Personal y permisos",
        "subtitle": "Crear cuentas, cambiar permisos y contraseñas",
        "narration": "Permisos necesita internet. El super admin crea una cuenta con nombre, correo y contraseña. En cada cuenta ordinaria puede cambiar permisos, poner una contraseña nueva, deshabilitar o eliminar. Deshabilitar y eliminar piden una confirmación. La cuenta de super admin puede cambiar su propia contraseña.",
    },
    {
        "kind": "title",
        "kicker": "MMI Registro",
        "title": "Listo para atender",
        "subtitle": "El código de lista encuentra a la persona. El código secreto cambia el día.",
        "narration": "El trabajo del personal es este: crear el evento, registrar o buscar a la persona, imprimir la hoja, marcar la atención y, cuando haga falta, asignar el día o agendar la siguiente cita. En el hospital la atención es por orden de llegada. El código de lista, como A-001, sirve para encontrar a la persona. El código secreto de seis números sirve para cambiar el día.",
    },
]


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_BOLD if bold else FONT_REG), size)


def wrap(draw: ImageDraw.ImageDraw, text: str, face: ImageFont.FreeTypeFont, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = word if not current else f"{current} {word}"
        if draw.textlength(trial, font=face) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def logo_image(max_w: int = 280) -> Image.Image | None:
    if not LOGO.exists():
        return None
    logo = Image.open(LOGO).convert("RGBA")
    pixels = logo.load()
    for y in range(logo.height):
        for x in range(logo.width):
            r, g, b, a = pixels[x, y]
            if r < 18 and g < 18 and b < 18:
                pixels[x, y] = (r, g, b, 0)
    ratio = max_w / logo.width
    return logo.resize((max_w, int(logo.height * ratio)), Image.Resampling.LANCZOS)


def paste_logo(canvas: Image.Image, y: int, max_w: int = 280) -> int:
    logo = logo_image(max_w)
    if logo is None:
        return y
    canvas.paste(logo, ((W - logo.width) // 2, y), logo)
    return y + logo.height


def title_card(scene: dict) -> Image.Image:
    canvas = Image.new("RGB", (W, H), PAPER)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, W, 10), fill=NAVY)
    draw.rectangle((0, H - 10, W, H), fill=NAVY)
    y = 78
    y = paste_logo(canvas, y, 300) + 28
    kicker = font(22)
    title = font(46, bold=True)
    subtitle = font(24)
    kw = draw.textlength(scene["kicker"], font=kicker)
    draw.text(((W - kw) / 2, y), scene["kicker"], font=kicker, fill=NAVY)
    y += 48
    for line in wrap(draw, scene["title"], title, W - 120):
        tw = draw.textlength(line, font=title)
        draw.text(((W - tw) / 2, y), line, font=title, fill=NAVY)
        y += 58
    draw.rectangle((W // 2 - 48, y + 8, W // 2 + 48, y + 12), fill=AQUA)
    y += 36
    for line in wrap(draw, scene["subtitle"], subtitle, W - 160):
        sw = draw.textlength(line, font=subtitle)
        draw.text(((W - sw) / 2, y), line, font=subtitle, fill=MUTED)
        y += 34
    return canvas


def shot_card(scene: dict) -> Image.Image:
    canvas = Image.new("RGB", (W, H), PAPER)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0, 0, W, 8), fill=NAVY)
    shot = Image.open(FRAMES / scene["image"]).convert("RGB")
    caption_h = 92
    top = 20
    box_w = W - 48
    box_h = H - caption_h - top - 12
    scale = min(box_w / shot.width, box_h / shot.height)
    shot = shot.resize((max(1, int(shot.width * scale)), max(1, int(shot.height * scale))), Image.Resampling.LANCZOS)
    canvas.paste(shot, ((W - shot.width) // 2, top + (box_h - shot.height) // 2))
    draw.rectangle((0, H - caption_h, W, H), fill=NAVY_DEEP)
    cap = font(26, bold=True)
    lines = wrap(draw, scene["caption"], cap, W - 64)
    ty = H - caption_h + (caption_h - len(lines) * 32) // 2
    for line in lines:
        tw = draw.textlength(line, font=cap)
        draw.text(((W - tw) / 2, ty), line, font=cap, fill=WHITE)
        ty += 32
    return canvas


async def speak(text: str, dest: Path) -> None:
    await edge_tts.Communicate(text, VOICE, rate="-6%").save(str(dest))


def audio_duration(path: Path) -> float:
    probe = subprocess.run([FFMPEG, "-i", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    for line in probe.stderr.splitlines():
        if "Duration:" in line:
            stamp = line.split("Duration:")[1].split(",")[0].strip()
            hours, minutes, seconds = stamp.split(":")
            return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    raise RuntimeError(f"No duration for {path}")


def encode_scene(image: Path, audio: Path, dest: Path, duration: float) -> None:
    subprocess.run(
        [FFMPEG, "-y", "-loop", "1", "-i", str(image), "-i", str(audio), "-c:v", "libx264", "-tune", "stillimage",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-t", f"{duration:.3f}", str(dest)],
        check=True, capture_output=True,
    )


def concat(parts: list[Path], dest: Path) -> None:
    listing = WORK / "concat.txt"
    listing.write_text("".join(f"file '{part.as_posix()}'\n" for part in parts), encoding="utf-8")
    subprocess.run([FFMPEG, "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(dest)], check=True, capture_output=True)


async def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    parts: list[Path] = []
    report = []
    for index, scene in enumerate(SCENES, start=1):
        stem = f"{index:02d}"
        image_path = WORK / f"{stem}.png"
        audio_path = WORK / f"{stem}.mp3"
        video_path = WORK / f"{stem}.mp4"
        card = title_card(scene) if scene["kind"] == "title" else shot_card(scene)
        card.save(image_path)
        await speak(scene["narration"], audio_path)
        duration = audio_duration(audio_path) + 0.4
        encode_scene(image_path, audio_path, video_path, duration)
        parts.append(video_path)
        report.append({"scene": index, "duration": round(duration, 2), "caption": scene.get("caption") or scene.get("title")})
        print(f"scene {index}/{len(SCENES)} {duration:.1f}s")
    concat(parts, OUT)
    total = sum(item["duration"] for item in report)
    (WORK / "report.json").write_text(json.dumps({"total": total, "scenes": report}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT} ({total:.1f}s)")


if __name__ == "__main__":
    asyncio.run(main())
