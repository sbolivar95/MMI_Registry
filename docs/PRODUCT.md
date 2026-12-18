# Product

MMI Registry is the digital paper trail for one hospital. Version 1 answers which day this person is coming. The registration stores whether the patient site or a staff member saved it.

The patient pre-registration is the top of the ophthalmic chart in [MEDICAL.pdf](MEDICAL.pdf): identity, contact, and the questions through “Have you had”. Age is calculated from the birth date. The visit date is the service day. The visual exam and the surgical report are filled by the doctor at the hospital and are not part of this registration. A person with no cédula can still register. The website asks for the cédula first so a returning person is not stored twice.

## People

| Person | How they enter | What they can do in v1 |
| --- | --- | --- |
| Patient | Public site, internet required | Create a registration, look it up, change the day, book a later visit |
| Staff | Installable admin app, invited account | Open days, set capacity, register, search, print |
| Super admin | Same admin app, seeded account | Everything staff can do, plus create staff users, change their passwords, disable or delete them, and grant or revoke their keys |

There is one hospital. There is no public staff signup. The super admin account is created by the database seed. Its credentials are delivered outside the repo.

Ordinary staff share one permission set. The super admin is the only person who can change that set, set a new password, disable the account, or delete it. The seeded super admin account cannot be disabled or deleted. A disabled person cannot sign in. Delete removes the Auth user and the profile. See [DATA_MODEL.md](DATA_MODEL.md).

## Patient workflow

The patient site is a website. It works on a phone and on a laptop. It requires internet for every step that saves data.

1. Creating a record starts with the cédula. If that number is already stored, the site does not open a blank form. A day today or later is the current cupo: the saved answers are shown read-only, and printing or moving that day still needs the secret code. If the only visit is in the past or was cancelled, the person chooses a new day. That keeps the same patient row, leaves the chart as it is, and issues a new code.
2. An unknown cédula continues to the full pre-registration, with that number filled in. The questions are name, birth date, gender, disability, address, occupation, glasses, phones, allergies, main problem, and history through “Have you had”. The form does not ask for an email.
3. Someone with no cédula says so on that first step. If they have never used MMI, they complete the same form without a cédula. If they have, they give their complete name and birth date. The server continues only when that pair matches exactly one person stored without a cédula. Zero matches and several matches use the same sentence, and the page does not list other people. A name search never opens a file that has a cédula.
4. The server saves the registration and shows a secret code once, in very large type, with the instruction to take a photo. The code is six digits, in two groups of three. The screen does not show a queue number. At the hospital, attention is first come, first served.
5. The photo is the copy they keep. `Guardar código` saves an image of the card from `Lo esperamos el` downward while the page is open. After that, the server no longer has the clear code. A copy by email waits for a later version.
6. Later, the patient looks the registration up with the cédula. That opens a page with the pre-registration and the actions for that visit. Printing and changing the day ask for the secret code. Looking up another person goes back to the search. If that visit’s day has already passed, the page says so and points them at a new cupo. `Ya me registré` is cédula-only. A person without a cédula uses the “ya vine antes” step on create.

The cédula is enough to open an upcoming registration. The secret code is required to print it or to change the day. The code alone is not enough either. The public form never overwrites a chart that is already stored. Staff may re-collect the chart when they register that person again after the old day has passed.

A patient has at most one active registration, and at most one cupo for today or a later day. Changing the day moves that upcoming registration. It does not create a second one. The move frees a place on the old day and takes a place on the new day in the same server transaction. If the new day is full, the current day stays as it is. A day that is already before today in `America/La_Paz` cannot be moved. The next visit is a new registration and a new code.

Someone who loses the code goes to staff. Staff look the person up, and staff can issue a new code. The previous code stops working.

## Admin workflow

1. Staff open the days patients are allowed to book.
2. Staff set how many registrations each day accepts.
3. Staff may raise or lower that number later. The number cannot go below the count of active registrations already saved on that day.
4. Staff may register a patient themselves, with the same pre-registration questions, including a person with no cédula. That registration uses the same pool of places as the website. If the person already has a day today or later, the desk is blocked the same way the website is. If the only visit is in the past, staff may register them again: the old visit is completed, the chart staff just collected is saved, and a new cupo is created.
5. A full day rejects new registrations from patients and from staff until someone raises the capacity.
6. At the hospital, staff search by cédula or by name and print the sheet. Staff do not need the secret code. Search keystrokes are not stored.

## Days and tickets

A service day is a Bolivia civil date (`America/La_Paz`, which does not observe daylight saving). The capacity is an integer count of active registrations, not a count of unused paper slips.

Patients and staff share that count. "Add as many tickets as they wish" means staff may raise the day's capacity. It does not mean a registration is stored past the current capacity.

The server still assigns an integer ticket number, unique among registrations on that day, so a cancelled number is not issued again. Devices do not invent that number, and no screen or printed sheet shows it. Attention at the hospital is first come, first served. A sheet printed before the server has accepted the registration is marked provisional and has no secret code yet. The code is created by the server and returned once, in that acceptance response. Staff print the confirmed sheet from that response. See [OFFLINE.md](OFFLINE.md).

Cancelling an active registration is a staff action. It frees a place and keeps the ticket number retired so it is not issued again. Patients do not cancel in v1. They change the day, or they ask staff for help.

Completing a visit is not a cancellation. It happens only when that person books a later visit, and only when the old service day is before today in `America/La_Paz`. The ticket number stays retired. The past day does not gain a place. Today still counts as the current visit.

## Activity

v1 does not keep an activity history. The patient file does not show Actividad. Rows already in `audit_log` are deleted. A database trigger discards any new row, so later changes are not stored as activity. Add that history only if the owner asks for it.

## Printed sheet

Staff print one page for the patient.

- An arrival sheet, from search, includes the name, cédula, day, and the pre-registration answers. It does not include a queue number or the secret code. Staff do not need the code to find the patient, and the server cannot rebuild a code it has already hashed.
- A registration sheet, printed from the response that just created the registration, includes those same fields plus the secret code. That is the paper copy when staff are the ones who just registered the patient.
- A replaced code is not printed. The patient file shows the new code so staff can send it to the patient, usually by WhatsApp. The words on that card are for staff. Leaving the screen drops the clear code.
- A provisional sheet, printed before the server has accepted an offline registration, includes the name, cédula, day, and a provisional mark. It does not include a code.

Layout rules are in [UI.md](UI.md). Extra sentences such as what to bring stay open until the hospital supplies that copy.

## Out of scope for v1

- Uploading medical records. The data model reserves a table so a later version can add them. Files are never part of the offline download.
- More than one hospital or department.
- Google Play, the Apple App Store, and any iOS installer. Android staff phones and tablets use a signed APK. iPhones and iPads use the website. Laptops use the website.
- Patients working offline.
- A password, magic link, or ongoing session for patients.
- A patient activity history, until the owner asks for it.
- Staff registering above capacity without raising the cap first.

## Open items

These are intentionally undecided. Do not fill them in with guesses.

| Item | What is blocked | What is already safe |
| --- | --- | --- |
| Doctor exam and surgical report | Screens for acuity, pressure, the glasses prescription, and the surgical report | The pre-registration stores the patient questions through “Have you had” |
| Email copy of the code | Asking for an address and sending the code | The screen shows the code. The photo and the open page are the copies. `patients.email` stays null |
| Supabase project creation | Running the hosted backend | Region is São Paulo (`sa-east-1`). Schema and offline behavior are already decided |
| Wording on the printed sheet beyond identity, day, ticket, and code | Final print copy | The required fields above |
