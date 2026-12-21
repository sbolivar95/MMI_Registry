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
- Do not use icon-only buttons, carousels, or a modal for the main path. Staff administration may open a dialog for one action. Each action button keeps an icon and a visible text label.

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

Open days with remaining places say how many are left in words, for example `Quedan 4 lugares`. A full day is not selectable. A closed day is not listed.

### Screens

1. **Start.** Logo, title, and two choices: solid `Crear un registro` and outlined `Ya me registré`. Under the card, a small text link `Acceso del personal` opens `/admin`. That link stays visible when the patient site is offline.
2. **Cédula.** Paso 1 de 3. Cédula and optional complement, plus `No tengo cédula`. Button: `Continuar`.
3. **No cédula.** If they have no cédula, ask `¿Ha usado los servicios de MMI antes?`. `No` opens the full form without a cédula. `Sí` asks for complete name and birth date. Button: `Continuar`. Zero matches and several matches both say `No pudimos identificar un registro. Pida ayuda en el hospital.` The page never lists other people, phones, addresses, or medical answers.
4. **Registration.** Paso 2 de 3 when the cédula is new, or when they have no cédula and have never used MMI. Two blocks. `Datos personales` is name, birth date (the screen shows the age; the person does not type it), gender (`Masculino` or `Femenino`), address, cédula and complement (filled and locked when the number was already given; omitted when they have none), occupation, phones, and one open day. The form does not ask for an email. `Datos médicos` is at the bottom: disability, glasses, allergies, main problem (at least one), and “¿Ha tenido?” (none is allowed; `Otro` needs a written answer). Button: `Elegir este día`. Do not ask for acuity, pressure, the glasses prescription, or the surgical report.
5. **Return cupo.** Paso 2 de 3 when the person is already stored and the last visit is in the past or cancelled. Show the name. With a cédula, also show the saved answers read-only. With no cédula, show only the name. Let them pick one open day. Button: `Elegir este día`. Do not edit the chart.
6. **Already booked.** When the person already has a day today or later, say they already have a cupo, show that day, and with a cédula show the saved answers. If staff already booked a later day, show that next day too. Link to the registration page when they have a cédula. Do not take a second place and do not issue a new code.
7. **Confirmation.** Paso 3 de 3. The large MMI logo leads the page. If the given names came from the form, the title includes them. Show the day, with its weekday, as the welcome line, and the secret code once, grouped with `formatSecretCode`. Do not show a ticket number. Include the sentence `Tome una foto de este código.` `Guardar código` saves an image that starts at `Lo esperamos el` and includes the day, the code, and the sentences under it. The logo, the title, and the button are not in that image. On a phone the share sheet is how the image is kept; a screenshot of the screen is the other copy. Say that at the hospital the staff will search for them, and that they will need the cédula and this code to look the registration up or to change the day. Leaving the page drops the clear code. Do not repeat the chart on this page.
8. **Lookup.** Cédula and optional complement. The secret code is not on this page. The error when nothing matches is `No encontramos un registro con esos datos.` If the visit’s day has passed, say `Ese registro ya pasó. Cree un cupo nuevo para otro día.` and offer a link to create. A match opens the registration page.
9. **Registration.** Name, cédula or `Sin cédula`, day, and the same pre-registration summary as the staff file: basic answers first, then only the medical answers that are present. On the visit day, if staff booked a later cupo, also show `Siguiente cita` with that day. After today, the later cupo is the day on this page. Actions: `Imprimir`, `Cambiar el día`, and `Consultar otro registro`. The code field says it is six numbers and opens a numeric keypad. Printing and changing the day require that code; a wrong code says `Revise el código de la foto.` The back action returns to lookup and does not ask for the code. Do not show a ticket number or a staff control. The sheet stays out of the printed page until the code is accepted.
10. **Change the day.** Reached only after the code is accepted. Show the day that will move. If a later cupo exists, that is the later day; today’s visit stays. Let them pick another open day that has places. State that the previous day will be released. It does not edit the chart. A day that already passed cannot be moved.

If the browser is offline, use the full-page message in [OFFLINE.md](OFFLINE.md). Do not leave a half-saved form.

## Admin app

The admin UI is the same desk tool in the laptop browser and in the Android APK: fast, quiet, and modern enough to scan, not a marketing page. No summary dashboard in v1. The APK opens on the admin login. It does not present the patient registration flow.

The shell is a navy sidebar: the section links, the signed-in name with Salir, and the snapshot time with Actualizar. The sidebar stays the height of the screen. The page beside it scrolls. Each link shows an icon and a short label. Contraer menú shrinks the sidebar to those icons; Ampliar menú restores the labels. The current section uses navy text on a light surface and an aqua bar. On a narrow screen those links stay closed until the person opens Menú; the snapshot time and Actualizar stay visible beside that control. The bottom of the sidebar shows the staff name and Salir. Search stays the first thing on the home screen. Buscar uses the same table-first lookup as a return visit on Registrar: the table of stored patients is the main view, and one `Cédula o nombre` field filters it. A person with no upcoming cupo still appears, with `Sin cupo actual`. Staff registration starts with `¿El paciente ya vino antes?`. A first visit opens the same pre-registration questions as the patient site, including `No tiene cédula`. A return visit shows the table of stored patients first, with that same search field. A miss says `No se encontró un paciente con esos datos.` and stays on that search. Days are the same selectable list as the patient site, not a dropdown. The patient file shows those answers and prints them on the sheet. A person without a cédula is labeled `Sin cédula`. The generated identifier is not shown.

- Base type may be `0.875rem` to `1rem`. Density is welcome. Hit targets on a touch screen are still at least `2.75rem`.
- The first control on the search screen is `Cédula o nombre`, focused when the screen opens, with a visible label. It matches cédula or name as the person types. There is no search button; Actualizar refreshes the snapshot. Search lists stored patients twenty at a time, with `Anterior` and `Siguiente`. A person with an active cupo shows that day; two cupos are two rows. A person with none shows `Sin cupo actual`. It also shows `Atendido` when staff marked the visit, and the reason when one is stored.
- The patient file shows the current upcoming day and the next day when both exist. If there is no upcoming cupo, it still opens the chart and says `Sin cupo actual`. If the staff user has `patients.register`, show `Ya fue atendido` on that current cupo even when the day is still in the future. If there is no later cupo, also show `Agendar siguiente cita` with open days after the current cupo and a required `Motivo` field. Staff may `Cambiar el día` on an upcoming cupo. Those actions sit in one compact card; day, motivo, and the submit share a row on a wide screen. The chart is not edited. Cancel opens a dialog for the chosen registration; the confirm button stays disabled until staff checks `Confirmo que quiero cancelar este cupo.` The dismiss label is `Volver`.
- The shell always shows the snapshot time from [OFFLINE.md](OFFLINE.md), Actualizar beside it, and, when the queue is not empty, how many calls are waiting. Salir with unsent calls opens a dialog; the confirm button stays disabled until staff checks `Confirmo que quiero borrar las acciones sin enviar.` Then it clears the session and the local copy.
- A `needs_attention` item is a blocking banner with the server's reason and two actions: correct it, or discard the local call. Discard opens a dialog; the confirm button stays disabled until staff checks `Confirmo que quiero descartar esta acción.`
- Search filters the table of stored patients by cédula or name in one field. Online it uses `list_patients`; offline it uses the snapshot. Use the offline miss message from [OFFLINE.md](OFFLINE.md) when the snapshot has no match. Do not say the person is unregistered. A provisional registration is labeled `provisional`, never with a client-made ticket number.
- Creating a staff user, changing a password, disabling, deleting, and granting or revoking a permission require internet. Those screens do not queue a call.
- Day and capacity edits show the current active count next to the capacity so a lower number that would fail is visible before submit. On a narrow Android screen the day table stacks; it does not clip actions off the edge.
- The shell hides a section the signed-in person cannot use. Opening that URL shows `No tiene permiso para esta acción.`
- Permission management is a screen only the super admin sees. It lists staff. Each ordinary staff card has labeled icon actions for permissions, password, disable or enable, and delete. Each action opens a dialog. Disable and delete require a confirmation checkbox (`Confirmo que quiero deshabilitar esta cuenta.` / `Confirmo que quiero eliminar esta cuenta.`) before the action runs. Enable does not. Permissions in that dialog are checkboxes for the five keys. The screen does not offer a control to grant or remove `is_super_admin`. The seeded super admin card can change that account's password. It does not offer disable, delete, or permission edits. A disabled person stays on the list and is labeled `Deshabilitado`. The patient file does not show Actividad.
- A new secret code on the patient file is a card for staff: the grouped code, `Compártalo con el paciente. Si sale de esta pantalla, el código no vuelve a mostrarse.`, and `Enviar por WhatsApp`. It is not printed and it does not use `Tome una foto de este código.` That sentence stays on the patient confirmation page. `Cerrar` clears the code from this screen.

### Print

Printing uses the browser print dialog and a print stylesheet. One page, no navigation, no buttons. The MMI logo may sit at the top of the sheet. That is branding, not chrome.

Every sheet includes:

- Patient given names and surnames
- Cédula, including the complement when it is not empty, or `Sin cédula`
- Service day, written as a Bolivia calendar date with the weekday, for example `martes, 15 de diciembre de 2026`. When a later cupo exists, a second line `Siguiente cita` with that day, and `Motivo` when staff wrote one.
- The pre-registration answers in two blocks: basic information first, then only the medical answers that are present
- One line that staff at the hospital will look the patient up by name or cédula

An arrival sheet does not add a queue number or the secret code.

A registration sheet, printed from the create response while that screen is open, adds the secret code and does not add a queue number. A reissued code is not on that sheet.

A provisional sheet adds the provisional line from [OFFLINE.md](OFFLINE.md) and omits the code.

Further sentences, such as what to bring, wait for hospital copy. Do not invent exam findings or clinical instructions. The doctor half of the chart stays off this sheet.

## Shared rules

- Use the same Spanish strings for a given state on every screen. The offline sentences in [OFFLINE.md](OFFLINE.md) are canonical.
- Do not put a staff control on a patient route, except the small `Acceso del personal` link on the start page.
- Do not reveal whether a cédula exists when the secret code is wrong.
- Do not show a secret-code hash, a password hash, or another staff user's session anywhere in the UI.
