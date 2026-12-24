# Product

MMI Registry is the digital paper trail for one hospital. Version 1 stores the pre-registration and, when there is one, which day this person is coming. A person may be registered with no visit day. Staff, or the patient on a later visit to the site, can give that day afterward. The registration stores whether the patient site or a staff member saved it.

The patient pre-registration is the top of the ophthalmic chart in [MEDICAL.pdf](MEDICAL.pdf): identity, contact, and the questions through “Have you had”. Age is calculated from the birth date. The visit date is the service day. The visual exam and the surgical report are filled by the doctor at the hospital and are not part of this registration. A person with no cédula can still register. The website asks for the cédula first so a returning person is not stored twice.

## People

| Person | How they enter | What they can do in v1 |
| --- | --- | --- |
| Patient | Public site, internet required | Create a registration, look it up, choose a day later, change the day, book a later visit |
| Staff | Installable admin app, invited account. On a laptop or iPhone they can also open it from the small `Acceso del personal` link on the patient start page | Open days, set capacity, register, assign a day, book the next visit, search, print |
| Super admin | Same admin app, seeded account | Everything staff can do, plus create staff users, change their passwords, disable or delete them, and grant or revoke their keys |

There is one hospital. There is no public staff signup. The super admin account is created by the database seed. Its credentials are delivered outside the repo.

Ordinary staff share one permission set. The super admin is the only person who can change that set, set a new password, disable the account, or delete it. The seeded super admin account cannot be disabled or deleted. A disabled person cannot sign in. Delete removes the Auth user and the profile. See [DATA_MODEL.md](DATA_MODEL.md).

## Patient workflow

The patient site is a website. It works on a phone and on a laptop. It requires internet for every step that saves data.

1. Creating a record starts with the cédula. If that number is already stored, the site does not open a blank form. A day today or later is the current cupo: the saved answers are shown read-only, and moving that day still needs the secret code. If staff already booked a later day, that later day is shown with today’s cupo. If the only visit is in the past or was cancelled, the person chooses a new day. That keeps the same patient row, leaves the chart as it is, and issues a new code. The website does not book a second place while any cupo for today or later exists.
2. An unknown cédula continues to the full pre-registration, with that number filled in. The questions are name, birth date, gender, disability, address, occupation, glasses, phones, allergies, main problem, and history through “Have you had”. The form does not ask for an email. A visit day is optional. The person may save the chart and leave the day for later.
3. Someone with no cédula says so on that first step. If they have never used MMI, they complete the same form without a cédula. If they have, they give their complete name and birth date. The server continues only when that pair matches exactly one person stored without a cédula. Zero matches and several matches use the same sentence, and the page does not list other people. A name search never opens a file that has a cédula.
4. The server saves the registration and shows the event list code (`A-001`) and a secret code once, in very large type, with the instruction to take a photo. The list code is the letter of the day they registered plus the next number in that event. The secret code is six digits, in two groups of three. The screen does not show a queue number. At the hospital, attention is first come, first served. If a day was chosen, the confirmation names that day. If no day was chosen, the confirmation still shows the codes and says the day can be given later.
5. The photo is the copy they keep. `Guardar código` saves an image of the card while the page is open. When a day was chosen, that image starts at `Lo esperamos el`. When no day was chosen, it starts at the code. After that, the server no longer has the clear code. A copy by email waits for a later version.
6. Later, the patient looks the registration up with the cédula. That opens a page with the pre-registration and the actions for that visit. If no day has been given yet, the page says `Sin cupo actual` and offers a link to choose a day. On the visit day the page shows today’s day and, when staff have booked it, the next day. After today, lookup shows the later cupo as the current registration. The patient can consult that day and print it without the secret code. Changing the day asks for the secret code. Looking up another person goes back to the search. If that visit’s day has already passed and there is no later cupo, the page says so and points them at a new cupo. `Ya me registré` is cédula-only. A person without a cédula uses the “ya vine antes” step on create.

The cédula is enough to open an upcoming registration, consult the day, and print it. The secret code is required only to change the day. The code alone is not enough either. The public form never overwrites a chart that is already stored. Staff may re-collect the chart when they register that person again after the old day has passed.

A patient may have one upcoming active cupo and one later active cupo at the same time. They may not have a third upcoming cupo. A stored person may also have no upcoming cupo. Changing the day moves one registration. If a later cupo exists, the patient moves that later cupo and the current visit stays. Otherwise the move is the upcoming registration. The move frees a place on the old day and takes a place on the new day in the same server transaction. If the new day is full, or the person already has a cupo on that day, the current day stays as it is. A day that is already before today in `America/La_Paz` cannot be moved. A return cupo the patient books after the old day has passed, or the first day a patient chooses after registering with no day, is a new registration and a new code. A next visit staff book, and a first day staff assign from the file, keep the same code.

Someone who loses the code goes to staff. Staff look the person up, and staff can issue a new code. The previous code stops working.

## Admin workflow

1. Staff create an event (for example `MMI 2027`) with a start date, an end date, a default cupo, and the specific dates inside that range that are open for registration. Those dates are chosen one by one, not as weekdays. The server opens a visit day for each marked date. Later events do not share those lists or cupos.
2. The first marked registration day of the event is letter `A`, the second is `B`, and so on. The first person who registers on that day is `A-001`, the next `A-002`. That list code is visible. It does not replace the secret six-digit code used to change the day. Opening the event shows each marked day with its letter. The event list can be filtered by that letter, and one field searches the list by cédula, name, or list code.
3. Staff may raise or lower that online cupo later on each visit day. It can be lower than the count of people already saved on that day; the public site then has no remaining places until the cupo is raised above that count. The public site only offers days while today is on or before the last marked registration day. Opening the event shows the list of people registered for it. One field filters that list by cédula, name, or list code. A row opens the patient file.
4. Staff may register a patient themselves. The register screen first asks whether the person already came. A first visit opens the same pre-registration questions as the website, including a person with no cédula. A return visit shows a table of stored patients. One field filters that table by cédula or name. If nothing matches, the desk stays on that search and says `No se encontró un paciente con esos datos.` It does not open a blank form. Days are chosen with `Abrir días`, which opens the day list in a dialog, not a dropdown. The form shows the chosen day or `Sin día`. Choosing a day is optional. Staff may save the chart with no visit day. Staff may register on an open day even when the online cupo is full. If the person already has a day today or later, the desk is blocked the same way the website is and opens the file. If the only visit is in the past, or the person has no cupo yet, staff may register them again: any past visit is completed, the saved chart is shown and may be updated, and a day may be chosen or left for later.
5. At the hospital, staff open Buscar. The table lists stored patients, including people with no upcoming cupo. One field filters that table by cédula, name, or list code. They open the patient file without the secret code. If that person registered after the last download and the desk is online, opening the file downloads a fresh snapshot first. If that person has no upcoming cupo, staff may `Asignar día` from the file onto an open cupo day. That first assigned day keeps the chart and the secret code. They mark `Ya fue atendido` on the current cupo even if that day is still in the future. That does not cancel the cupo and does not free a place. After that mark, staff cannot `Cambiar el día` or `Cancelar cupo` for that visit. They book the next day from that same file, with a short written reason (for example cirugía, control, or post-operatorio), even before the current visit day. The current cupo stays until the day has passed. The next visit may be any calendar day after today in `America/La_Paz` and after the current cupo; it does not have to be an open cupo day. If that date has no `service_days` row, the server stores a closed day so the public site still cannot book it. Staff follow-up does not raise the online cupo. The chart is not rewritten and the secret code does not change. They cannot book a second later cupo. When that later day becomes the current visit, staff may book the following return the same way. Staff may also change the first upcoming appointment from the file, without the secret code, onto another open cupo day, only when that visit is not yet marked attended. Visual exams, glasses, specialists, analyses, and visto bueno stay off this registry.
6. A full day rejects new registrations from the public site until someone raises the online cupo. Staff registration and staff change-day are not blocked by that limit.
7. Search shows one row per person. That row shows the next visit they still have to attend, and the reason when that visit has one. It does not show an already attended cupo. A follow-up does not add a second person. Staff do not need the secret code. Search keystrokes are not stored.

## Days and tickets

An event is a named campaign with its own days and list codes. A service day belongs to one event. It is a Bolivia civil date (`America/La_Paz`, which does not observe daylight saving). The capacity is the online self-registration limit for that visit day, not a count of unused paper slips. Public remaining places are that number minus active registrations already saved. Staff may still register, assign a day, book a next visit, or move a visit when remaining is zero. A registration with no day does not take a place.

The visible list code (`A-001`) is unique inside the event for that registration letter. The server still assigns an integer ticket number, unique among registrations on that visit day, so a cancelled number is not issued again. Devices do not invent that number. Attention at the hospital is first come, first served. The list code is shown on confirmation, print, Buscar, and the patient file. A sheet printed before the server has accepted the registration is marked provisional and has no secret code yet. The code is created by the server and returned once, in that acceptance response. Staff print the confirmed sheet from that response. See [OFFLINE.md](OFFLINE.md).

Cancelling an active registration is a staff action. It frees a place and keeps the ticket number retired so it is not issued again. Patients do not cancel in v1. They change the day, or they ask staff for help.

Completing a visit is not a cancellation. Booking a next visit does not complete the current cupo. Completing happens when that person books a later visit after the old service day is before today in `America/La_Paz`, and when a leftover past `active` row remains after a later cupo already exists. The ticket number stays retired. The past day does not gain a place. The earliest upcoming day still counts as the current visit.

## Activity

v1 does not keep an activity history. The patient file does not show Actividad. Rows already in `audit_log` are deleted. A database trigger discards any new row, so later changes are not stored as activity. Add that history only if the owner asks for it.

## Printed sheet

Staff print one page for the patient.

- An arrival sheet, from search, includes the name, cédula, event list code when there is one, day when there is one, and the pre-registration answers. When a later cupo exists, the sheet also shows that next day. It does not include a queue number or the secret code. Staff do not need the code to find the patient, and the server cannot rebuild a code it has already hashed.
- A follow-up sheet, printed after staff book the next day, is an arrival sheet for that later day. It does not include a new code.
- A registration sheet, printed from the response that just created the registration, includes those same fields plus the event list code and the secret code. That is the paper copy when staff are the ones who just registered the patient. If no day was chosen, the sheet omits the day.
- A replaced code is not printed. The patient file shows the new code so staff can send it to the patient, usually by WhatsApp. The words on that card are for staff. Leaving the screen drops the clear code.
- A provisional sheet, printed before the server has accepted an offline registration, includes the name, cédula, day when there is one, and a provisional mark. It does not include a code.
- An ophthalmic chart, printed from the patient file with `Imprimir ficha`, is page 1 of the hospital paper form on Oficio (216 × 330 mm). It fills the registration answers through “Have you had” and leaves the doctor exam blank for handwriting. It does not include the secret code, a queue number, or the surgical report. A provisional registration still prints the provisional line. Staff still print the arrival or registration sheet with `Imprimir hoja`. Patients do not print this chart.

Layout rules are in [UI.md](UI.md). Extra sentences such as what to bring stay open until the hospital supplies that copy.

## Out of scope for v1

- Uploading medical records. The data model reserves a table so a later version can add them. Files are never part of the offline download.
- More than one hospital or department.
- Google Play, the Apple App Store, and any iOS installer. Android staff phones and tablets use a signed APK. iPhones and iPads use the website. Laptops use the website.
- Patients working offline.
- A password, magic link, or ongoing session for patients.
- A patient activity history, until the owner asks for it.
- Tracking visual exams, glasses, specialists, Dra. Evy, analyses, or visto bueno. Staff write a short reason on the next appointment; that is not a station checklist.
- Booking surgery, the post-operative consult, and the visit in 1 week all at once. Staff book one next day at a time.

## Open items

These are intentionally undecided. Do not fill them in with guesses.

| Item | What is blocked | What is already safe |
| --- | --- | --- |
| Doctor exam and surgical report | Screens for acuity, pressure, the glasses prescription, and the surgical report | The pre-registration stores the patient questions through “Have you had” |
| Email copy of the code | Asking for an address and sending the code | The screen shows the code. The photo and the open page are the copies. `patients.email` stays null |
| Supabase project creation | Running the hosted backend | Region is São Paulo (`sa-east-1`). Schema and offline behavior are already decided |
| Wording on the printed sheet beyond identity, day, ticket, and code | Final print copy | The required fields above |
