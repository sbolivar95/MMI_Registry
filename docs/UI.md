# UI

Two layouts, one React app. Patient screens are for older adults and must make the next step obvious. Admin screens are a dense desk tool. Product rules are in [PRODUCT.md](PRODUCT.md). Offline messages that must stay word-for-word are in [OFFLINE.md](OFFLINE.md).

Interface copy is Spanish (`es-BO`). Format calendar days in `America/La_Paz`.

The visual identity matches [Medical Ministry International](https://www.mmi.org/): navy for headings and primary actions, aqua as a quiet accent, light surfaces, and the official two-color logo. Tokens and components live in `apps/web/src/styles.css` and `apps/web/src/ui`. New screens reuse those; they do not invent a second look.

## Visual identity

| Token | Value | Use |
| --- | --- | --- |
| Navy | `#003B64` | Headings, primary buttons, focus ring, admin bar |
| Navy deep | `#002C54` | Pressed primary, admin bar edge |
| Aqua | `#61C4D7` | Logo accent, selected day, active nav underline, subtle bands |
| Aqua soft | `#E7F6F9` | Patient page wash, selected surfaces |
| Ink | `#1A1A1A` | Body text |
| Muted | `#4A5C68` | Supporting text, snapshot time |
| Paper | `#F4FAFC` | Patient page background |
| Desk | `#F3F6F8` | Admin page background |
| White | `#FFFFFF` | Cards, fields, secondary buttons |
| Line | `#C5D5DE` | Borders |
| Danger | `#9A3412` on `#FFF7ED` | Errors and needs-attention |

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
- Do not use icon-only buttons, carousels, or a modal for the main path.

### Future screens

Before adding a screen, read this file and reuse `apps/web/src/ui`. Then check:

1. Patient or admin layout, never both.
2. Navy and aqua tokens, dark text on light, color not the only signal.
3. Type size and touch target for that surface.
4. Visible labels, focus, one `h1`, Spanish copy.
5. Phone, tablet, and laptop widths.
6. The offline or print state, when the screen has one.

## Patient site

The patient site is online only. A phone and a laptop both use one column, centered, with a short line length. The welcome is logo-led: the MMI mark, generous white space, a thin aqua detail, and two stacked choices. No photography and no illustration.

### Reading and controls

- Body text is at least `1.25rem`. Line height is at least `1.5`.
- The secret code on the confirmation screen is at least `2.5rem`, letter-spaced, grouped, and selectable.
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

1. **Start.** Logo, title, and two choices: solid `Crear un registro` and outlined `Ya me registré`.
2. **Identity and day.** The fields are the identity columns in [DATA_MODEL.md](DATA_MODEL.md) until the hospital supplies the rest of the form. Include the cédula complement when the person has one. The person picks one open day. Email is optional and labeled as the way to receive a copy of the code.
3. **Confirmation.** Show the day, the official ticket number, and the secret code once, grouped with `formatSecretCode`. Include the sentence `Tome una foto de este código.` The page can be printed while it is open. If an email was entered, say that a copy was sent there as well. Say that at the hospital the staff will search for them, and that they will need the cédula and this code to look the registration up or to change the day. Leaving the page drops the clear code.
4. **Lookup.** Cédula, optional complement, and secret code. Cédula and code are required. The error for an unknown pair is the same either way: `No encontramos un registro con esos datos.`
5. **Change the day.** Show the current day. Let them pick another open day that has places. State that the previous day will be released.

If the browser is offline, use the full-page message in [OFFLINE.md](OFFLINE.md). Do not leave a half-saved form.

## Admin app

The admin UI is the same desk tool in the laptop browser and in the Android APK: fast, quiet, and modern enough to scan, not a marketing page. No summary dashboard in v1. The APK opens on the admin login. It does not present the patient registration flow.

The shell is navy with the MMI logo, the snapshot time, and a queue count when calls are waiting. The current section is marked in the nav with navy text and an aqua underline. Search stays the first thing on the home screen.

- Base type may be `0.875rem` to `1rem`. Density is welcome. Hit targets on a touch screen are still at least `2.75rem`.
- The first control on the search screen is the search box, focused when the screen opens, with a visible label.
- The shell always shows the snapshot time from [OFFLINE.md](OFFLINE.md) and, when the queue is not empty, how many calls are waiting.
- A `needs_attention` item is a blocking banner with the server's reason and two actions: correct it, or discard the local call.
- Search matches cédula or name against the snapshot when offline, and against `download_snapshot` when online. Use the offline miss message from [OFFLINE.md](OFFLINE.md) when the snapshot has no match. Do not say the person is unregistered. A provisional registration is labeled `provisional`, never with a client-made ticket number.
- Creating a staff user, and granting or revoking a permission, require internet. Those screens do not queue a call.
- Day and capacity edits show the current active count next to the capacity so a lower number that would fail is visible before submit. On a narrow Android screen the day table stacks; it does not clip actions off the edge.
- Permission management is a screen only the super admin sees. It lists staff and the six keys. It does not offer a control to grant or remove `is_super_admin`.
- Activity history is an online screen. Offline, say that the full history needs internet, and list only this device's unsynced actions for that patient.

### Print

Printing uses the browser print dialog and a print stylesheet. One page, no navigation, no buttons. The MMI logo may sit at the top of the sheet. That is branding, not chrome.

Every sheet includes:

- Patient given names and surnames
- Cédula, including the complement when it is not empty
- Service day, written as a Bolivia calendar date
- One line that staff at the hospital will look the patient up by name or cédula

An arrival sheet adds the official ticket number and does not add the secret code.

A registration sheet, printed from the create or reissue response while that screen is open, adds the official ticket number and the secret code.

A provisional sheet adds the provisional line from [OFFLINE.md](OFFLINE.md) and omits the code and the official number.

Further sentences, such as what to bring, wait for hospital copy. Do not invent clinical instructions.

## Shared rules

- Use the same Spanish strings for a given state on every screen. The offline sentences in [OFFLINE.md](OFFLINE.md) are canonical.
- Do not put a staff control on a patient route.
- Do not reveal whether a cédula exists when the secret code is wrong.
- Do not show a secret-code hash, a password hash, or another staff user's session anywhere in the UI.
