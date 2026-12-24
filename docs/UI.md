# UI

Two layouts, one React app. Patient screens are for older adults and must make the next step obvious. Admin screens are a dense desk tool. Product rules are in [PRODUCT.md](PRODUCT.md). Offline messages that must stay word-for-word are in [OFFLINE.md](OFFLINE.md).

Interface copy is Spanish (`es-BO`). Format calendar days in `America/La_Paz`.

The visual identity matches [Medical Ministry International](https://www.mmi.org/): navy for headings and primary actions, aqua as a quiet accent, light surfaces, and the official two-color logo. Tokens and components live in `apps/web/src/styles.css` and `apps/web/src/ui`. New screens reuse those; they do not invent a second look.

## Visual identity

| Token     | Value                  | Use                                                     |
| --------- | ---------------------- | ------------------------------------------------------- |
| Navy      | `#003B64`              | Headings, primary buttons, focus ring, admin sidebar    |
| Navy deep | `#002C54`              | Pressed primary, sidebar edge                           |
| Aqua      | `#61C4D7`              | Logo accent, selected day, active nav bar, subtle bands |
| Aqua soft | `#E7F6F9`              | Patient page wash, selected surfaces                    |
| Ink       | `#1A1A1A`              | Body text                                               |
| Muted     | `#4A5C68`              | Supporting text, snapshot time                          |
| Paper     | `#F4FAFC`              | Patient page background                                 |
| Desk      | `#F3F6F8`              | Admin page background                                   |
| White     | `#FFFFFF`              | Cards, fields, secondary buttons                        |
| Line      | `#C5D5DE`              | Borders                                                 |
| Danger    | `#9A3412` on `#FFF7ED` | Errors and needs-attention                              |

Body text stays dark on a light surface. Navy on white and white on navy both meet at least 7:1. Aqua is decoration; do not use it as the only way to mark an error, a selected day, or a provisional sheet. Do not put body text in aqua on white.

The logo file is `apps/web/public/mmi-logo.png`, copied from the MMI site so staff still see it offline. Use `BrandMark`. Do not hotlink the public website.

### Type

- Patient screens use Atkinson Hyperlegible at `1.25rem`, line height at least `1.5`.
- Admin screens use Source Sans 3 at `0.875rem` to `1rem`.
- One `h1` per screen. Patient titles may be `2rem`. Admin titles stay smaller.
- Do not set marketing-site uppercase on patient buttons. Older adults need sentence case.

### Space and controls

- Radius is `0.9rem` for cards and `0.75rem` for buttons and fields.
- Patient primary actions are at least `3.5rem` tall and full width on narrow screens. One primary button per screen.
- Admin hit targets are at least `2.75rem` on a touch screen.
- Show a `3px` navy focus ring. Every control has a visible label. Placeholders do not replace labels.
- Do not use icon-only buttons, carousels, or a modal for the main path. Choosing a visit day is the exception: `Abrir días` opens a dialog with the day list. Staff administration may also open a dialog for one action. Each action button keeps an icon and a visible text label.

### Future screens

Before adding a screen, read this file and reuse `apps/web/src/ui`. Then check:

1. Patient or admin layout, never both.
2. Navy and aqua tokens, dark text on light, color not the only signal.
3. Type size and touch target for that surface.
4. Visible labels, focus, one `h1`, Spanish copy.
5. Phone, tablet, and laptop widths.
6. The offline or print state, when the screen has one.

## Patient site

The patient site is online only. The welcome is one column, centered, with a short line length: the MMI mark, generous white space, a thin aqua detail, and two stacked choices. No photography and no illustration. The registration form is wider. From tablet width up, its fields sit in two columns. On a phone they stack. Basic information comes first. Medical questions are a separate block at the bottom.

### Reading and controls

- Body text is at least `1.25rem`. Line height is at least `1.5`.
- The secret code on the confirmation screen is six digits in two groups of three, at least `2.5rem`, letter-spaced, and selectable.
- Text and icon-free controls meet contrast of at least 4.5:1 against the background. Prefer 7:1 for body text.
- The main action is a button at least `3.5rem` tall, full width on narrow screens, with a text label. One primary button per screen.
- Input text is at least `1.25rem` so the fields are readable and mobile browsers do not zoom the page out from under the person.

### Each step

Every numbered step shows:

- `Paso N de M`
- One sentence that says what happens after the button
- The primary button label as a verb (`Continuar`, `Elegir este día`, `Guardar el cambio`)

Errors appear next to the field and again in one summary at the top of the step, in plain language.

Open days with remaining places say how many are left in words, for example `Quedan 4 lugares`. On the patient site a full day is not selectable. Staff may still pick a full day; that option says `Cupo en línea completo.` A closed day is not listed on either day picker.

### Screens

1. **Start.** Logo, title, and two choices: solid `Crear un registro` and outlined `Ya me registré`. Under the card, a small text link `Acceso del personal` opens `/admin`. That link stays visible when the patient site is offline.
2. **Cédula.** Paso 1 de 3. Cédula and optional complement, plus `No tengo cédula`. Button: `Continuar`.
3. **No cédula.** If they have no cédula, ask `¿Ha usado los servicios de MMI antes?`. `No` opens the full form without a cédula. `Sí` asks for complete name and birth date. Button: `Continuar`. Zero matches and several matches both say `No pudimos identificar un registro. Pida ayuda en el hospital.` The page never lists other people, phones, addresses, or medical answers.
4. **Registration.** Paso 2 de 3 when the cédula is new, or when they have no cédula and have never used MMI. Two blocks. `Datos personales` is name, birth date (the screen shows the age; the person does not type it), gender (`Masculino` or `Femenino`), address, cédula and complement (filled and locked when the number was already given; omitted when they have none), occupation, phones, and an optional open day. The form shows the chosen day or `Sin día`. `Abrir días` opens a dialog with the labeled day list; that list includes `Sin día`. The form does not ask for an email. `Datos médicos` is at the bottom: disability, glasses, allergies, main problem (at least one), and “¿Ha tenido?” (none is allowed; `Otro` needs a written answer). Button: `Guardar registro`. Do not ask for acuity, pressure, the glasses prescription, or the surgical report.
5. **Return cupo.** Paso 2 de 3 when the person is already stored and the last visit is in the past or cancelled, or when they were registered with no day. Show the name. With a cédula, also show the saved answers read-only. With no cédula, show only the name. Let them pick one open day. Button: `Elegir este día`. Do not edit the chart.
6. **Already booked.** When the person already has a day today or later, say they already have a cupo, show that day, and with a cédula show the saved answers. If staff already booked a later day, show that next day too. Link to the registration page when they have a cédula. Do not take a second place and do not issue a new code.
7. **Confirmation.** Paso 3 de 3. The large MMI logo leads the page. If the given names came from the form, the title includes them. When a day was chosen, show that day, with its weekday, as the welcome line. When no day was chosen, say `Sin día.` Show the event list code (`A-001`) when the server returned one, then the secret code once, grouped with `formatSecretCode`. Do not show a ticket number. Include the sentence `Tome una foto de este código.` `Guardar código` saves an image that starts at `Lo esperamos el` when a day was chosen, or at the list code when no day was chosen, and includes the sentences under it. The logo, the title, and the button are not in that image. On a phone the share sheet is how the image is kept; a screenshot of the screen is the other copy. Say that at the hospital the staff will search for them, that they can consult the day with the cédula, and that they will need the secret code to change the day. Leaving the page drops the clear secret code. Do not repeat the chart on this page.
8. **Lookup.** Cédula and optional complement. The secret code is not on this page. The error when nothing matches is `No encontramos un registro con esos datos.` If the visit’s day has passed, say `Ese registro ya pasó. Cree un cupo nuevo para otro día.` and offer a link to create. A match opens the registration page, including a person who was registered with no day yet.
9. **Registration.** Name, cédula or `Sin cédula`, day or `Sin cupo actual`, and the same pre-registration summary as the staff file: basic answers first, then only the medical answers that are present. On the visit day, if staff booked a later cupo, also show `Siguiente cita` with that day. After today, the later cupo is the day on this page. If there is no day yet, offer `Elegir un día` and hide `Cambiar el día`. Actions when a day exists: `Imprimir`, `Cambiar el día`, and `Consultar otro registro`. Consulting and printing do not ask for the secret code. The code field says it is six numbers and opens a numeric keypad. Changing the day requires that code; a wrong code says `Revise el código de la foto.` The back action returns to lookup and does not ask for the code. Do not show a ticket number or a staff control.
10. **Change the day.** Reached only after the code is accepted. Show the day that will move. If a later cupo exists, that is the later day; today’s visit stays. Let them pick another open day that has places. State that the previous day will be released. It does not edit the chart. A day that already passed cannot be moved.

If the browser is offline, use the full-page message in [OFFLINE.md](OFFLINE.md). Do not leave a half-saved form.

## Admin app

The admin UI is the same desk tool in the laptop browser and in the Android APK: fast, quiet, and modern enough to scan, not a marketing page. No summary dashboard in v1. The APK opens on the admin login. It does not present the patient registration flow.

The shell is a navy sidebar: the section links, the signed-in name with Salir, and the snapshot time with `Pendientes` and `Actualizar` side by side under it. The sidebar stays the height of the screen. The page beside it scrolls. Each link shows an icon and a short label. Contraer menú shrinks the sidebar to those icons; Ampliar menú restores the labels. The current section uses navy text on a light surface and an aqua bar. On a narrow screen the shell is one navy bar across the top: Menú and the snapshot time. Menú opens the section links from the left; while that menu is open the same control reads Cerrar. `Pendientes` and `Actualizar` sit in that menu, under the section links. When calls are waiting, Menú also shows that count. The menu and its dimmed backdrop start below the bar, so Cerrar stays reachable. The bottom of the sidebar, and of the open menu, shows the staff name and Salir. Search stays the first thing on the home screen. Buscar uses the same table-first lookup as a return visit on Registrar: the table of stored patients is the main view, and one `Cédula o nombre` field filters it. A person with no upcoming cupo still appears, with `Sin cupo actual`. Staff registration starts with `¿El paciente ya vino antes?`. A first visit opens the same pre-registration questions as the patient site, including `No tiene cédula`. A return visit shows the table of stored patients first, with that same search field. A miss says `No se encontró un paciente con esos datos.` and stays on that search. Eventos is the section that used to be Días. Visit days are chosen with `Abrir días`, which opens the same labeled day list as the patient site, not a dropdown. The form shows the chosen day or `Sin día`. The list includes `Sin día`. The patient file shows those answers and prints them on the arrival sheet. Staff with `patients.print` also print the hospital ophthalmic chart from that file. A person without a cédula is labeled `Sin cédula`. The generated identifier is not shown.

- Base type may be `0.875rem` to `1rem`. Density is welcome. Hit targets on a touch screen are still at least `2.75rem`, except the compact `Cerrar`, `Abrir`, and `Actualizar` actions on Eventos.
- The first control on the search screen is `Cédula o nombre`, focused when the screen opens, with a visible label. It matches cédula, name, or list code as the person types. There is no search button; Actualizar refreshes the snapshot. Search lists stored patients twenty at a time, with `Anterior` and `Siguiente`. One person is one row. That row shows only the next visit they still have to attend, and the reason when that visit has one. An already attended cupo is not listed. If nothing is left to attend, the row says `Sin cupo actual`.
- The patient file is two sheets. The identity sheet is name, cédula or `Sin cédula`, and the pre-registration summary. The visit sheet is titled `Visita` and shows what happened and what is next: `Día` for the current cupo, `Siguiente cita` when a later cupo exists, and `Motivo` when staff wrote one. If there is no upcoming cupo, that sheet says `Sin cupo actual`. Do not put the visit dates on the identity sheet on screen; they still print on the arrival sheet. Do not show `En el hospital el personal lo buscará por su nombre o su cédula.` on the staff file or on a printed sheet. If the staff user has `patients.register` and there is no upcoming cupo, show `Asignar día` with the same open cupo days as Eventos. If the staff user has `patients.register`, show `Ya fue atendido` on that current cupo even when the day is still in the future. After that mark, hide `Cambiar el día` and `Cancelar cupo` for that visit. If there is no later cupo, also show `Agendar siguiente cita` with a calendar for any day after today and after the current visit, plus a required `Motivo` field. The calendar cannot pick a day that already passed. Staff may `Cambiar el día` on the first upcoming appointment that is not yet attended. That control is a button on the visit sheet; it opens a dialog with the same open cupo days as Eventos. The dismiss label is `Volver`. Follow-up day, motivo, and the submit share a row on a wide screen. The chart is not edited. `Cancelar cupo` opens a dialog for that visit; the confirm button stays disabled until staff checks `Confirmo que quiero cancelar este cupo.` The dismiss label is `Volver`. Do not label that action `Cancelar registro`.
- The shell always shows the snapshot time from [OFFLINE.md](OFFLINE.md). On a wide screen, `Pendientes` and `Actualizar` sit beside each other under that time, not in the section list. On a narrow screen they sit in the open menu. `Pendientes` opens the queue and shows a count when calls are waiting. Salir with unsent calls opens a dialog; the confirm button stays disabled until staff checks `Confirmo que quiero borrar las acciones sin enviar.` Then it clears the session and the local copy.
- A `needs_attention` item is a blocking banner with the server's reason and two actions: correct it, or discard the local call. Discard opens a dialog; the confirm button stays disabled until staff checks `Confirmo que quiero descartar esta acción.`
- Search filters the table of stored patients by cédula, name, or list code in one field. Online it uses `list_patients`; offline it uses the snapshot. If online search finds a person who is not yet in the copy, the desk downloads a fresh snapshot so the file can open. Use the offline miss message from [OFFLINE.md](OFFLINE.md) when the snapshot has no match. Do not say the person is unregistered. A provisional registration is labeled `provisional`, never with a client-made ticket number.
- Creating a staff user, changing a password, disabling, deleting, and granting or revoking a permission require internet. Those screens do not queue a call.
- Eventos replaces Días y cupos. Staff create an event with name, start, end, a default cupo, and the specific dates inside that range that are open for registration. Those dates appear as a week calendar of labeled checkboxes after the range is chosen, not as weekdays of attention. Each cell is the day number; a selected day shows its list letter (`A`, then `B`) in a reserved slot so the grid does not shift or truncate. Opening the event shows each marked registration day with its letter (`A`, then `B`), cupos, and the event list with codes such as `A-001`. The list can be filtered by letter. It also has one `Cédula o nombre` field that filters by cédula, name, or list code. A row opens the patient file. That cupo limits self-registration on the website; staff may register more people than the number. `Cerrar` or `Abrir` sits beside `Actualizar`. On a narrow Android screen the tables stack; they do not clip actions off the edge.
- The shell hides a section the signed-in person cannot use. Opening that URL shows `No tiene permiso para esta acción.`
- Permission management is a screen only the super admin sees. It lists staff. Each ordinary staff card has labeled icon actions for permissions, password, disable or enable, and delete. Each action opens a dialog. Disable and delete require a confirmation checkbox (`Confirmo que quiero deshabilitar esta cuenta.` / `Confirmo que quiero eliminar esta cuenta.`) before the action runs. Enable does not. Permissions in that dialog are checkboxes for the five keys. The screen does not offer a control to grant or remove `is_super_admin`. The seeded super admin card can change that account's password. It does not offer disable, delete, or permission edits. A disabled person stays on the list and is labeled `Deshabilitado`. The patient file does not show Actividad.
- A new secret code on the patient file is a card for staff: the grouped code, `Compártalo con el paciente. Si sale de esta pantalla, el código no vuelve a mostrarse.`, and `Enviar por WhatsApp`. It is not printed and it does not use `Tome una foto de este código.` That sentence stays on the patient confirmation page. `Cerrar` clears the code from this screen.

### Print

Printing uses the browser print dialog and a print stylesheet. One page, no navigation, no buttons. The MMI logo may sit at the top of the sheet. That is branding, not chrome.

Every sheet includes:

- Patient given names and surnames
- Cédula, including the complement when it is not empty, or `Sin cédula`
- Service day, written as a Bolivia calendar date with the weekday, for example `martes, 15 de diciembre de 2026`, when a day has been given. When a later cupo exists, a second line `Siguiente cita` with that day, and `Motivo` when staff wrote one.
- The event list code (`A-001`) when the registration has one
- The pre-registration answers in two blocks: basic information first, then only the medical answers that are present

An arrival sheet does not add a queue number or the secret code.

A registration sheet, printed from the create response while that screen is open, adds the secret code and does not add a queue number. A reissued code is not on that sheet.

A provisional sheet adds the provisional line from [OFFLINE.md](OFFLINE.md) and omits the code.

Staff with `patients.print` also print the hospital ophthalmic chart from the patient file with `Imprimir ficha`, when the pre-registration is in the copy. That print is Oficio (216 × 330 mm), one page, and follows page 1 of [MEDICAL.pdf](MEDICAL.pdf): registration answers filled, doctor exam blank. The glasses “CUAL” line stays blank. DATE/FECHA is the current cupo day, or empty when there is no day. Hole punches are omitted. The chart is not shown on screen. `Imprimir hoja` still prints the arrival or registration sheet. Patients do not print the chart. Browsers request Oficio; staff load that paper and confirm the size in the print dialog when the printer does not pick it.

Further sentences, such as what to bring, wait for hospital copy. Do not invent exam findings or clinical instructions. The doctor half of the chart stays off the arrival and registration sheets.

## Shared rules

- Use the same Spanish strings for a given state on every screen. The offline sentences in [OFFLINE.md](OFFLINE.md) are canonical.
- Do not put a staff control on a patient route, except the small `Acceso del personal` link on the start page.
- Do not reveal whether a cédula exists when the secret code is wrong.
- Do not show a secret-code hash, a password hash, or another staff user's session anywhere in the UI.
