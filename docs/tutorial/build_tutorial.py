"""Build the Spanish v1 tutorial video from captured screens."""

from __future__ import annotations

import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
FRAMES = ROOT / "frames"
WORK = ROOT / "work"
OUT = ROOT / "MMI-Registro-tutorial-es.mp4"
LOGO = ROOT.parent.parent / "apps" / "web" / "public" / "mmi-logo.png"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "es-BO-SofiaNeural"
W, H = 1280, 720
NAVY = (0, 59, 100)
NAVY_DEEP = (0, 44, 84)
AQUA = (97, 196, 215)
PAPER = (244, 250, 252)
INK = (26, 26, 26)
WHITE = (255, 255, 255)
MUTED = (74, 92, 104)

FONT_REG = Path(r"C:\Windows\Fonts\segoeui.ttf")
FONT_BOLD = Path(r"C:\Windows\Fonts\segoeuib.ttf")


SCENES = [
    {
        "kind": "title",
        "kicker": "Medical Ministry International",
        "title": "Tutorial de MMI Registro",
        "subtitle": "Cómo registrar un día, consultar el cupo y atender en el hospital",
        "narration": "Bienvenidos al tutorial de MMI Registro. Esta es la versión uno: sirve para saber qué día viene cada persona al hospital. Hay dos partes. El paciente usa el sitio web, con internet. El personal usa la aplicación de administración, en la computadora o en el teléfono Android.",
    },
    {
        "kind": "shot",
        "image": "tutorial-20-inicio-telefono.png",
        "phone": True,
        "caption": "El paciente abre el sitio en el teléfono",
        "narration": "El paciente entra al sitio desde el teléfono o la computadora. En la pantalla de inicio hay dos botones grandes: Crear un registro, y Ya me registré. Abajo está el enlace Acceso del personal. El sitio del paciente necesita internet en cada paso que guarda datos.",
    },
    {
        "kind": "shot",
        "image": "tutorial-01-inicio.png",
        "caption": "Inicio: Crear un registro o Ya me registré",
        "narration": "Si es la primera vez, o si el día anterior ya pasó, pulse Crear un registro. Si ya tiene un cupo y quiere verlo, imprimirlo o cambiar el día, pulse Ya me registré.",
    },
    {
        "kind": "shot",
        "image": "tutorial-02-cedula.png",
        "caption": "Paso 1 de 3: escriba la cédula",
        "narration": "Crear un registro empieza por la cédula. Escriba el número y, si tiene, el complemento. Pulse Continuar. Si esa cédula ya está guardada, el sitio no abre una ficha en blanco: muestra el cupo o pide un día nuevo. Si no tiene cédula, pulse No tengo cédula.",
    },
    {
        "kind": "shot",
        "image": "tutorial-03-datos-personales.png",
        "caption": "Paso 2 de 3: datos personales",
        "narration": "Si la cédula es nueva, se abre la ficha. Primero van los datos personales: nombres, apellidos, fecha de nacimiento, género, dirección, ocupación y celulares. La edad se calcula sola. No se pide correo electrónico.",
    },
    {
        "kind": "shot",
        "image": "tutorial-04-datos-medicos.png",
        "caption": "Elija el día y complete los datos médicos",
        "narration": "Más abajo elija un día abierto. Cada día dice cuántos lugares quedan. Un día lleno no se puede elegir en el sitio del paciente. Al final están los datos médicos: discapacidad, lentes, alergias, el problema principal, y las preguntas de Ha tenido. El examen del médico no se llena aquí. Pulse Elegir este día.",
    },
    {
        "kind": "shot",
        "image": "tutorial-09-codigo-completo.png",
        "caption": "Paso 3 de 3: tome una foto del código",
        "narration": "Al guardar, aparece el código secreto una sola vez, en números grandes. Tome una foto de este código. También puede pulsar Guardar código. Si sale de esta página, el código no vuelve a mostrarse. En el hospital no hay número de fila: la atención es por orden de llegada. Puede consultar su día con la cédula. Para cambiar el día necesitará este código.",
    },
    {
        "kind": "shot",
        "image": "tutorial-08-consultar.png",
        "caption": "Ya me registré: busque con la cédula",
        "narration": "Más tarde, pulse Ya me registré y escriba la cédula. El código no se pide en esta pantalla. Si el día ya pasó y no hay otra cita, el sitio le pide crear un cupo nuevo.",
    },
    {
        "kind": "shot",
        "image": "tutorial-10-su-registro-acciones.png",
        "caption": "Su registro: cambiar el día pide el código",
        "narration": "Si hay un cupo vigente, verá el nombre, la cédula, el día y la ficha. Puede consultar e imprimir sin el código. Para cambiar el día, escriba el código de la foto. Un código incorrecto dice: Revise el código de la foto. Consultar otro registro vuelve a la búsqueda.",
    },
    {
        "kind": "shot",
        "image": "tutorial-11-cambiar-dia.png",
        "caption": "Cambiar el día libera el día anterior",
        "narration": "Cambiar el día muestra el día actual y los otros días abiertos con lugares. Al guardar, el día anterior queda libre. Si el hospital ya agendó una cita posterior, se mueve esa cita y la visita actual se mantiene. El paciente no cancela el cupo en esta versión: cambia el día, o pide ayuda al personal.",
    },
    {
        "kind": "shot",
        "image": "tutorial-06-sin-cedula.png",
        "caption": "Sin cédula: diga si ya usó MMI",
        "narration": "Si no tiene cédula, el sitio pregunta si ya usó los servicios de MMI. Si es la primera vez, completa la misma ficha, sin cédula. Si ya vino antes, escribe el nombre completo y la fecha de nacimiento.",
    },
    {
        "kind": "shot",
        "image": "tutorial-07-buscar-nombre.png",
        "caption": "Sin cédula y ya vino antes: nombre y fecha de nacimiento",
        "narration": "Esa búsqueda solo abre el registro cuando el nombre y la fecha coinciden con una sola persona guardada sin cédula. Si no hay coincidencia, o hay varias, el sitio pide ayuda en el hospital y no muestra a otras personas.",
    },
    {
        "kind": "title",
        "kicker": "Personal del hospital",
        "title": "Aplicación de administración",
        "subtitle": "Buscar, registrar, abrir días e imprimir la hoja",
        "narration": "Ahora el personal. En la computadora se entra por Acceso del personal, o directo a la aplicación. En Android se instala el archivo APK firmado. El iPhone usa el sitio web. No hay alta pública: el super admin crea las cuentas.",
    },
    {
        "kind": "shot",
        "image": "tutorial-12-entrar.png",
        "caption": "El personal entra con correo y contraseña",
        "narration": "La primera vez se necesita internet. Escriba el correo y la contraseña, y pulse Entrar. Después el dispositivo guarda una copia. Si no hay red, el personal puede seguir buscando, registrando e imprimiendo con esa copia.",
    },
    {
        "kind": "shot",
        "image": "tutorial-13-buscar.png",
        "caption": "Buscar: una fila por persona",
        "narration": "Al entrar, lo primero es Buscar. La tabla muestra a las personas guardadas. Un solo campo filtra por cédula o por nombre. Cada fila muestra la próxima visita que falta atender. Si no hay cupo, dice Sin cupo actual. El personal no necesita el código secreto para abrir la ficha. Los nombres de este video son de ejemplo.",
    },
    {
        "kind": "shot",
        "image": "tutorial-16-registrar.png",
        "caption": "Registrar: pregunte si el paciente ya vino",
        "narration": "En Registrar, primero pregunte si el paciente ya vino antes. Si es la primera vez, se abre la misma ficha del sitio, también para quien no tiene cédula. El personal puede registrar aunque el cupo en línea de ese día esté completo.",
    },
    {
        "kind": "shot",
        "image": "tutorial-17-registrar-retorno.png",
        "caption": "Si ya vino, búsquelo en la tabla",
        "narration": "Si ya vino antes, aparece la tabla de pacientes. Filtre por cédula o nombre y pulse Elegir. Si no hay coincidencia, el escritorio se queda en la búsqueda y no abre una ficha en blanco. Si la persona ya tiene un día de hoy en adelante, el registro se detiene y se abre su ficha.",
    },
    {
        "kind": "shot",
        "image": "tutorial-18-dias.png",
        "caption": "Días y cupos: el cupo limita el registro en línea",
        "narration": "En Días y cupos se abren los días que el paciente puede elegir, de hoy en adelante. El cupo limita cuántas personas se registran solas en el sitio. El personal puede registrar más. También se puede cerrar un día, o cambiar el cupo y pulsar Actualizar.",
    },
    {
        "kind": "shot",
        "image": "tutorial-14-ficha.png",
        "caption": "La ficha muestra el pre-registro e imprime la hoja",
        "narration": "Al abrir la ficha se ve el pre-registro. Imprimir hoja saca una página con el nombre, la cédula o Sin cédula, el día y las respuestas. La hoja de llegada no lleva el código secreto ni un número de fila. Si el paciente perdió el código, el personal puede emitir uno nuevo y compartirlo, por ejemplo por WhatsApp.",
    },
    {
        "kind": "shot",
        "image": "tutorial-15-visita.png",
        "caption": "Visita: atendido, cambiar el día o agendar la siguiente cita",
        "narration": "En Visita, Ya fue atendido marca la llegada, aunque el día todavía no haya llegado. Después de esa marca ya no se cambia ni se cancela ese cupo. Cambiar el día mueve la cita a otro día abierto. Cancelar cupo libera el lugar, con una confirmación. Agendar siguiente cita guarda un día posterior y un motivo corto, por ejemplo cirugía o control. La cita actual se mantiene.",
    },
    {
        "kind": "shot",
        "image": "tutorial-19-pendientes.png",
        "caption": "Sin red, las acciones quedan en Pendientes",
        "narration": "La barra muestra la hora de la copia, Pendientes y Actualizar. Si no hay internet, cada acción se guarda en este dispositivo. Cuando vuelve la red, se envían en orden. Si el servidor rechaza una acción, queda en Pendientes para corregirla o descartarla. No se inventa otro número en el aparato. Una hoja impresa antes de que el servidor acepte el registro sale marcada como provisional.",
    },
    {
        "kind": "title",
        "kicker": "MMI Registro, versión 1",
        "title": "Listo para el hospital",
        "subtitle": "El paciente guarda el código. El personal busca por nombre o cédula.",
        "narration": "Eso es la versión uno. El paciente crea el registro, toma la foto del código y puede cambiar el día. El personal abre los días, registra, busca, imprime y agenda la siguiente cita. Si el paciente pierde el código, pide ayuda en el hospital. Gracias.",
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
    x = (W - logo.width) // 2
    canvas.paste(logo, (x, y), logo)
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
    if scene.get("phone"):
        box_w = 340
    scale = min(box_w / shot.width, box_h / shot.height)
    new_size = (max(1, int(shot.width * scale)), max(1, int(shot.height * scale)))
    shot = shot.resize(new_size, Image.Resampling.LANCZOS)
    x = (W - shot.width) // 2
    y = top + (box_h - shot.height) // 2
    canvas.paste(shot, (x, y))
    draw.rectangle((0, H - caption_h, W, H), fill=NAVY_DEEP)
    cap = font(26, bold=True)
    lines = wrap(draw, scene["caption"], cap, W - 64)
    text_h = len(lines) * 32
    ty = H - caption_h + (caption_h - text_h) // 2
    for line in lines:
        tw = draw.textlength(line, font=cap)
        draw.text(((W - tw) / 2, ty), line, font=cap, fill=WHITE)
        ty += 32
    return canvas


async def speak(text: str, dest: Path) -> None:
    communicate = edge_tts.Communicate(text, VOICE, rate="-8%")
    await communicate.save(str(dest))


def audio_duration(path: Path) -> float:
    probe = subprocess.run(
        [FFMPEG, "-i", str(path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    for line in probe.stderr.splitlines():
        if "Duration:" in line:
            stamp = line.split("Duration:")[1].split(",")[0].strip()
            hours, minutes, seconds = stamp.split(":")
            return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    raise RuntimeError(f"No duration for {path}")


def encode_scene(image: Path, audio: Path, dest: Path, duration: float) -> None:
    subprocess.run(
        [
            FFMPEG,
            "-y",
            "-loop",
            "1",
            "-i",
            str(image),
            "-i",
            str(audio),
            "-c:v",
            "libx264",
            "-tune",
            "stillimage",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-t",
            f"{duration:.3f}",
            str(dest),
        ],
        check=True,
        capture_output=True,
    )


def concat(parts: list[Path], dest: Path) -> None:
    listing = WORK / "concat.txt"
    listing.write_text("".join(f"file '{part.as_posix()}'\n" for part in parts), encoding="utf-8")
    subprocess.run(
        [
            FFMPEG,
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(listing),
            "-c",
            "copy",
            str(dest),
        ],
        check=True,
        capture_output=True,
    )


def prepare_frames() -> None:
    source = FRAMES / "tutorial-10-su-registro-completo.png"
    dest = FRAMES / "tutorial-10-su-registro-acciones.png"
    shot = Image.open(source).convert("RGB")
    top = int(shot.height * 0.42)
    shot.crop((0, top, shot.width, shot.height)).save(dest)


async def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    prepare_frames()
    parts: list[Path] = []
    report = []
    for index, scene in enumerate(SCENES, start=1):
        stem = f"{index:02d}"
        image_path = WORK / f"{stem}.png"
        audio_path = WORK / f"{stem}.mp3"
        video_path = WORK / f"{stem}.mp4"
        card = title_card(scene) if scene["kind"] == "title" else shot_card(scene)
        card.save(image_path)
        if not audio_path.exists():
            await speak(scene["narration"], audio_path)
        duration = audio_duration(audio_path) + 0.45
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
