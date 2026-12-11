# Product

MMI Registry is the digital paper trail for one hospital. Version 1 answers two questions: which day is this person coming, and who recorded that.

The signup field list, and what to do when a person has no cédula de identidad, will be added when they are decided. The rest of this document is the rule until then.

## People

| Person | How they enter | What they can do in v1 |
| --- | --- | --- |
| Patient | Public site, internet required | Create one registration, look it up, change the day |
| Staff | Installable admin app, invited account | Open days, set capacity, register, search, print, read a patient's activity |
| Super admin | Same admin app, seeded account | Everything staff can do, plus create staff users and grant or revoke their keys |

There is one hospital. There is no public staff signup. The super admin account is created by the database seed. Its credentials are delivered outside the repo.

Ordinary staff share one permission set. The super admin is the only person who can change that set. See [DATA_MODEL.md](DATA_MODEL.md).

## Patient workflow

The patient site is a website. It works on a phone and on a laptop. It requires internet for every step that saves data.

1. The patient creates a registration and chooses one open day that still has places.
2. The server saves the registration, assigns the official ticket number, and shows a secret code once, in very large type, with the instruction to take a photo.
3. If the patient typed an email address, the server also sends the code to that address. Email is optional. The photo is the copy they keep. The confirmation page can be printed only while it is still open. After that, the server no longer has the clear code.
4. Later, the patient can look the registration up and can move it to another open day.

Viewing and editing both require the cédula and the secret code together. The cédula alone is widely known, so it is not enough to open or change a record. The code alone is not enough either.

A patient has at most one active registration. Changing the day moves that registration. It does not create a second one. The move frees a place on the old day and takes a place on the new day in the same server transaction. If the new day is full, the current day stays as it is.

Someone who loses the code goes to staff. Staff look the person up, and staff can issue a new code. The previous code stops working. Both the lookup and the new code are logged.

## Admin workflow

1. Staff open the days patients are allowed to book.
2. Staff set how many registrations each day accepts.
3. Staff may raise or lower that number later. The number cannot go below the count of active registrations already saved on that day. Raising the number is logged.
4. Staff may register a patient themselves. That registration uses the same pool of places as the website.
5. A full day rejects new registrations from patients and from staff until someone raises the capacity.
6. At the hospital, staff search by cédula or by name and print the sheet. Staff do not need the secret code. Opening the patient record is logged. Search keystrokes are not.

## Days and tickets

A service day is a Bolivia civil date (`America/La_Paz`, which does not observe daylight saving). The capacity is an integer count of active registrations, not a count of unused paper slips.

Patients and staff share that count. "Add as many tickets as they wish" means staff may raise the day's capacity. It does not mean a registration is stored past the current capacity.

The official ticket number is an integer assigned by the server, unique among registrations on that day. Devices do not invent the official number. A sheet printed before the server has accepted the registration is marked provisional and has no secret code yet. The code is created by the server and returned once, in that acceptance response. Staff print the confirmed sheet from that response. See [OFFLINE.md](OFFLINE.md).

Cancelling an active registration is a staff action. It frees a place, keeps the ticket number retired so it is not issued again, and writes an audit row. Patients do not cancel in v1. They change the day, or they ask staff for help.

## Logs

Every change to a patient or to their day writes an append-only audit row:

- who did it (a staff user, or the patient themselves)
- what changed, as the state before and the state after
- whether it came from the patient site or the admin app
- which device, when the action is from the admin app
- when the device recorded it, and when the server accepted it

The row that created the registration is the answer to "who registered this person." Self-registration stores a patient actor and a null staff user. Staff registration stores the staff user.

Nobody edits or deletes a log row. Staff with `patients.activity.read` can read a patient's activity when the admin device is online. The activity history is not part of the offline snapshot in v1.

## Printed sheet

Staff print one page for the patient.

- An arrival sheet, from search, includes the name, cédula, day, and official ticket number. It does not include the secret code. Staff do not need the code to find the patient, and the server cannot rebuild a code it has already hashed.
- A registration sheet, printed from the response that just created or reissued the code, includes those same fields plus the secret code. That is the paper copy when staff are the ones who just registered the patient, or when staff replace a lost code.
- A provisional sheet, printed before the server has accepted an offline registration, includes the name, cédula, day, and a provisional mark. It does not include a code or an official number.

Layout rules are in [UI.md](UI.md). Extra sentences such as what to bring stay open until the hospital supplies that copy.

## Out of scope for v1

- Uploading medical records. The data model reserves a table so a later version can add them. Files are never part of the offline download.
- More than one hospital or department.
- Google Play, the Apple App Store, and any iOS installer. Android staff phones and tablets use a signed APK. iPhones and iPads use the website. Laptops use the website.
- Patients working offline.
- A password, magic link, or ongoing session for patients.
- Editing or deleting audit rows.
- Staff registering above capacity without raising the cap first.

## Open items

These are intentionally undecided. Do not fill them in with guesses.

| Item | What is blocked | What is already safe |
| --- | --- | --- |
| Signup fields beyond identity | New columns and patient-form screens | Identity columns in [DATA_MODEL.md](DATA_MODEL.md) |
| A person with no cédula | Whether v1 will accept that registration | `identifier_type` can gain a new value without rewriting old rows |
| Email delivery provider | The optional code email | The screen always shows the code, whether or not email is configured |
| Supabase project creation | Running the hosted backend | Region is São Paulo (`sa-east-1`). Schema and offline behavior are already decided |
| Wording on the printed sheet beyond identity, day, ticket, and code | Final print copy | The required fields above |
