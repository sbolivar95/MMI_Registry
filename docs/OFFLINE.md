# Offline

Patients need internet. This document is about admin devices only. The tools are in [ARCHITECTURE.md](ARCHITECTURE.md). The rows they mirror are in [DATA_MODEL.md](DATA_MODEL.md).

An admin device that has been online once can search, register, assign a day, book the next visit, edit days and capacity, and print with no network. It does that from a downloaded snapshot plus a queue of Supabase function calls. It does not merge databases with other devices. When the network returns, it refreshes the Auth session, sends the saved calls in order, then replaces the snapshot.

## What is downloaded

Refresh the snapshot after each successful online session start, after a direct online write, after a replay finishes, when staff press Actualizar, and when staff open Buscar, an event, or a patient file for a person who is not yet in the copy.

The snapshot contains:

- The signed-in staff user and their permission keys
- Events that have not ended yet, and every `service_days` row for those events (or whose `service_date` is today or later in `America/La_Paz`)
- Every registration on those days, including cancelled rows so ticket numbers already retired stay visible. Completed visits on those days are included the same way.
- Every `patients` row: names, identifier type, identifier fields, and the pre-registration chart (birth date, contact, disability, glasses, allergies, main problem, and history through “Have you had”). A `none` identifier value is stored so the row can round-trip; screens show `Sin cédula` instead of that value. `email` may be present on an older row and is null for a new registration. Screens do not show it. Registrations on those event days still carry status, day, ticket number, list letter and number, `visit_reason`, `attended_at`, and `version`. A person with no upcoming cupo stays in the snapshot so Buscar can open the file.
- `snapshot_downloaded_at` from the server clock, plus the `device_id`

The snapshot does not contain:

- Password hashes, refresh-token hashes, or secret-code hashes
- Clear secret codes, except the single create or reissue response described below
- `audit_log` (the table is empty; do not download it)
- Exam measurements, the glasses prescription, and the surgical report
- `patient_documents` or file bytes
- Other staff users' credentials

The server creates the secret code and returns the clear value once, in the create or reissue response. For a registration staff just created, the device may hold that response on the page where it appeared until the confirmed sheet is printed or the staff member opens another admin page, whichever comes first. A reissued code is shown on that same page so staff can send it to the patient. It is not printed. Opening another admin page drops the clear code. There is no later fetch that can reveal a code. If it was not sent in time, staff reissue a new code. Do not put secret codes in the general patient download.

## Freshness

The admin shell shows the snapshot time in Spanish, in `America/La_Paz`, for example `Datos al viernes, 11 de diciembre, 09:40`. On a wide screen, `Pendientes` and `Actualizar` sit with that time. On a narrow screen the time stays on the top bar, and those two controls sit in the menu. Actualizar downloads a new snapshot and replaces the local copy, keeping rows that exist only on this device. With no connection the screen says `Se necesita internet para actualizar la copia.` and leaves the current copy in place. `Pendientes` opens the queue and shows a count when calls are waiting.

A patient who registers on the website after this download is not on the device. Online Buscar still lists that person from `list_patients`. Opening the file, or opening Buscar or the event while online, downloads a fresh snapshot so the desk can search and open the record. Offline search that finds nothing uses this message, with the snapshot time filled in:

`No está en la copia de este dispositivo. Conéctese a internet para buscar en el registro completo. La copia es del {fecha}.`

Do not show "no registrado" for an offline miss. Staff registration of a return visit uses that same lookup against the snapshot when there is no network. A miss stays on the search; it does not open a blank form. The patient table on that screen is the copy on the device until internet returns.

## Local writes

While offline, or when an online mutation times out, append one outbox record and apply the change to the local snapshot so the desk can see its own work.

Outbox record:

| Field | Meaning |
| --- | --- |
| `idempotency_key` | uuid, generated once, reused on every attempt. Also included inside `args` |
| `rpc_name` | One of the queued functions in [ARCHITECTURE.md](ARCHITECTURE.md) |
| `args` | JSON arguments, matching the Zod schema in `packages/shared` |
| `actor_user_id` | the signed-in staff user |
| `device_id` | this install |
| `client_timestamp` | device clock when the person confirmed the action |
| `status` | `pending`, `sending`, `synced`, or `needs_attention` |
| `last_error` | null, or the server's business error |
| `attempts` | integer |

The local snapshot may show a provisional ticket label. It does not assign `ticket_number`. The provisional reference is `{device_id short}-{local sequence}` and exists only so two local prints on the same device can be told apart before sync.

Online writes that get a normal RPC success do not stay in the queue. Online writes that time out are stored with the same idempotency key the attempt already used.

Creating a staff user, granting a permission, and revoking a permission are online only. They are not outbox records. The screen asks for a connection.

## Replay

When the device has a working connection:

1. Refresh the Supabase Auth session. If the refresh fails, stop and ask the staff user to sign in. Leave the queue untouched.
2. Send `pending` calls with `supabase.rpc`, FIFO. One device, one queue, no parallel sends. Later calls may depend on earlier ones (open a day, then register on it).
3. On success, mark that call `synced`, then send the next.
4. On a network error or a 5xx response, leave it `pending`, increment `attempts`, and retry with backoff. Do not skip ahead.
5. On a business rejection (see below), mark that call `needs_attention`, store the error, and stop. Calls behind it stay `pending` and are not sent.
6. After the queue is fully synced, call `download_snapshot` and replace the local snapshot.

A business rejection is not retried automatically. The staff user either edits the call and queues the corrected one, or discards it. Discard opens a dialog; the confirm button stays disabled until staff checks `Confirmo que quiero descartar esta acción.` Discard removes it from the queue and from the local snapshot only. It does not delete a row the server already stored. If the server stored it, the next snapshot brings it back.

A business rejection is a Postgres exception that PostgREST returns as a client error with a JSON message. Show that message in Spanish. Do not classify it as a network failure.

## Business rejections

The server returns a specific error. The admin UI shows that reason in Spanish.

| Situation | Result |
| --- | --- |
| The day is full when a patient-site call arrives | Needs attention only for public self-register and public change-day. Staff register, staff change-day, and staff follow-up are not blocked by a full online cupo |
| The day is closed or does not exist | Needs attention for register and change-day. Staff follow-up on a missing or closed date succeeds: the server stores a closed day if needed |
| The patient already has a cupo for today or a later day (website or another device) | Needs attention. Do not create a second first registration |
| The visit was already marked attended | Needs attention. Do not move or cancel that cupo |
| The patient already has a later cupo | Needs attention. Do not create a second later day |
| Day move sent a `version` that is not the server's current `version` | Needs attention. Show the server day from the error body |
| Idempotency key reused with different arguments | Needs attention |
| The new event overlaps another event’s dates | Needs attention. Do not create a second campaign on those days |

A replay that matches an existing idempotency key and the same arguments is success, even if the device was not sure the first attempt landed.

## Provisional print

If the server has not accepted the registration yet, the sheet still prints, without a secret code, with this line:

`Registro provisional. Vuelva a imprimir cuando haya internet para obtener el código.`

When the replay response arrives, it includes the clear code once. Staff print the confirmed sheet from that response before leaving the screen. A later snapshot does not have the clear code. The sheet never shows a queue number. Attention at the hospital is first come, first served.

## Patient site

The patient site has no snapshot and no outbox. If the browser is offline, the page replaces the form with:

`Se necesita internet para registrar o cambiar su día. Cuando tenga conexión, vuelva a abrir esta página.`

Do not keep the typed answers as a registration. The person submits again when they are online.
