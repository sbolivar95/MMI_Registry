# Architecture

This document locks the tools and the shape of the system. Workflow rules are in [PRODUCT.md](PRODUCT.md). Sync details are in [OFFLINE.md](OFFLINE.md). Tables are in [DATA_MODEL.md](DATA_MODEL.md).

## System

Supabase is the backend: Postgres, staff login, and the callable functions. The admin app does not talk to Postgres while the network is down. It uses a copy on the device, then sends the saved calls when the network returns.

```mermaid
flowchart TD
  patientWeb[PatientSiteNeedsInternet] --> rpc[SupabaseRpc]
  adminApp[AdminAppOnDevice] --> snapshot[DownloadedSnapshot]
  adminApp --> outbox[QueuedRpcCalls]
  snapshot --> offlineWork[SearchRegisterPrintOffline]
  outbox --> replay[ReplayRpcWhenOnline]
  replay --> rpc
  rpc --> refresh[DownloadSnapshot]
  refresh --> snapshot
```

- The patient site calls Supabase functions, and only while online.
- The admin app calls Supabase when it can. It also keeps a snapshot and a queue of function calls in IndexedDB.
- Postgres is the only shared database. Devices do not sync with each other.
- After a successful replay, the device replaces its snapshot with a new download. It does not merge field-by-field.
- Supabase Realtime is not the sync path. A device that was offline would miss the stream. The snapshot download is the refresh.

## Tools

Offline behavior is "download what the desk needs, save the function calls, send them later." Supabase does not do that by itself. The admin app adds a small queue in front of `supabase.rpc`.

| Concern | Tool | Why this one |
| --- | --- | --- |
| Language | TypeScript | One language for the UI, the queued calls, and the generated database types |
| UI | React, Vite, React Router | Staff UI is React. Patients use the same build with a second route tree |
| Laptop admin app | Web app manifest + service worker | Staff open the site on a laptop and can install it from the browser |
| Android admin app | Capacitor, release APK | The same React admin app bundled in a signed APK. Staff install the file. No store |
| Backend | Supabase | Hosted Postgres, staff Auth, SQL functions, and Storage later for medical files |
| On-device data | Dexie on IndexedDB | Snapshot and outbox survive reloads. The service worker caches the app shell only |
| Staff login | Supabase Auth | Email and password. The client stores the session in IndexedDB so the installed app can reopen offline |
| Mutations | Postgres functions called with `supabase.rpc` | One function, one transaction: capacity, ticket number, idempotency |
| Schema | SQL migrations in `supabase/migrations` | Applied with the Supabase CLI. Types are generated from the project |
| Queue contracts | Zod in `packages/shared` | The outbox validates arguments before it stores a call |
| New staff accounts | Edge Functions `create-staff-user` and `manage-staff-user` | The browser never holds the service-role key. Creating an Auth user, setting a password, banning, and deleting an Auth user need that key |

Leave these out of v1:

- A custom HTTP server, Drizzle, or a hand-rolled session table
- PowerSync, RxDB, ElectricSQL, and any other sync product
- Supabase Realtime as the way devices catch up
- Direct table inserts from the browser for registrations, days, permissions, or the audit log
- Google Play, the Apple App Store, and an iOS installer
- React Native, Expo, and a second patient app
- A patient password store, including a Supabase Auth user per patient

The React screens do not call Capacitor plugins for registration, search, the queue, or print. The website and the APK stay one UI. Capacitor is the Android shell.

## How staff open it

| Device | How it opens |
| --- | --- |
| Laptop | The website. The start page has a small `Acceso del personal` link to `/admin`. The browser can also install it so the next open is an icon |
| Android phone or tablet | The signed APK. The icon opens the bundled admin app. The phone does not need to visit the website first |
| iPhone or iPad | The website. There is no App Store build and no iOS installer |

The APK launches the admin login. It is not a patient app. Patients stay on the website.

The hospital distributes the APK as a file: a direct download, a chat attachment, or a copy over USB. Android will ask the person to allow install from that source. Updates are a new APK, built with the same signing key and a higher version code. A different key makes Android treat it as another app. The signing key stays outside git.

The Android project sets `android:allowBackup="false"` so a phone backup does not copy the patient snapshot off the device.

Build the release APK from the Capacitor Android project. Do not build an Android App Bundle for Play.

## Repository

The repository already uses this layout. Do not add a second app or a second backend beside it.

```
apps/web                         Patient routes and admin routes
apps/web/android                 Capacitor Android project. Release builds produce the signed APK
supabase/migrations              SQL schema, functions, and grants
supabase/functions/create-staff-user
supabase/functions/manage-staff-user
packages/shared                  Permission keys, RPC names, Zod arguments
```

`apps/web` has two route trees and two layouts:

- Patient layout: `/` and the registration flow. No service-worker data sync and no Dexie queue.
- Admin layout: `/admin`. This is the installable app. It owns Dexie, the snapshot refresh, and the outbox.

## Callable functions

The browser roles `anon` and `authenticated` have no privileges on the business tables. Row Level Security is enabled and there is no allow-policy. Writes happen inside `SECURITY DEFINER` functions with a locked `search_path`. Each function is granted only to the role that may call it.

Staff functions receive the signed-in user as `auth.uid()`. They reject a disabled profile. They call `has_permission(uid, key)` for the operational check. The web app may hide a control the user cannot use. Hiding is not the check.

| Function | Who calls it | Offline queue |
| --- | --- | --- |
| `list_open_days` | Patient site, anon | No |
| `download_snapshot` | Staff | No. This is the download |
| `list_patients` | Staff, `patients.search` or `patients.register`. Lookup table of every stored person | No |
| `register_patient` | Staff, `patients.register`. Visit day optional. A missing day stores the patient and issues the secret code, with no cupo | Yes |
| `assign_visit_day` | Staff, `patients.register`. First upcoming day for a person with no cupo today or later. Open cupo day. Does not rewrite the chart or rotate the code | Yes |
| `book_follow_up` | Staff, `patients.register`. Next visit on any future day after the current cupo, with a written reason, even before that visit day. Creates a closed `service_days` row when that date was never opened. Does not rewrite the chart or rotate the code | Yes |
| `mark_attended` | Staff, `patients.register`. Marks the current cupo as seen, even before that service day. Does not cancel or complete the cupo | Yes |
| `staff_change_registration_day` | Staff, `patients.register`. Moves the first upcoming appointment onto another open cupo day, without the secret code | Yes |
| `cancel_registration` | Staff, `patients.register` | Yes |
| `reissue_secret_code` | Staff, `patients.register` | Yes |
| `create_event` | Staff, `days.manage`. Name, start, end, selected registration dates, default cupo. Opens those visit days | Yes |
| `open_service_day` | Staff, `days.manage`. A day inside an existing event | Yes |
| `close_service_day` | Staff, `days.manage` | Yes |
| `set_capacity` | Staff, `capacity.manage` | Yes |
| `record_patient_view` | Unused by the patient file. A device that already queued it still succeeds and stores nothing | Yes |
| `grant_permission` | Super admin | No. User administration is online only |
| `revoke_permission` | Super admin | No |
| `list_staff` | Super admin | No |
| `register_self` | Patient site, anon. New people only. A cédula that already exists is refused. Visit day optional | No |
| `identify_patient` | Patient site, anon. Looks up a cédula before the form | No |
| `identify_patient_by_name` | Patient site, anon. Exact name and birth date, `none` rows only | No |
| `book_return_visit` | Patient site, anon. New cupo for a known person. Does not rewrite the chart | No |
| `find_registration` | Patient site, anon. Opens a stored person with no upcoming cupo yet, as well as a current visit | No |
| `lookup_registration` | Patient site, anon. Checks the secret code before a day change | No |
| `change_registration_day` | Patient site, anon. Refuses a day that is already before today | No |

`create-staff-user` is an Edge Function, not an RPC. It checks that the caller is the super admin, creates the Auth user with the service role, then inserts `staff_profiles` and the five permission rows. It is online only.

`manage-staff-user` is the other Auth Edge Function. It checks that the caller is the super admin, then disables, enables, deletes, or sets a new password for a staff user. Disable writes `disabled_at` and bans the Auth user. Enable reverses both. Delete removes dependent staff rows as described in [DATA_MODEL.md](DATA_MODEL.md), then deletes the profile and the Auth user. Neither function is queued.

`is_super_admin` is a column on `staff_profiles`, true only for the seeded account in v1. It is not a permission key, so the permission screen cannot give it away.

The seed grants every staff user, including the super admin, all five operational keys. An enabled super admin also passes `has_permission` for every key without those rows. `download_snapshot` then returns all five keys for that account. The key list is in [DATA_MODEL.md](DATA_MODEL.md).

## Time

Store instants as `timestamptz` in UTC. Store a service day as a `date` with no time. That date is a Bolivia civil date. Do not derive it by formatting a UTC timestamp, or a registration made in the evening can land on the next day.

`download_snapshot` treats "today" as `(timezone('America/La_Paz', now()))::date`.

Display dates and the snapshot freshness time in `America/La_Paz` with Spanish copy (`es-BO`).

## Staff authentication

- Staff sign in with email and password through Supabase Auth.
- The password is not written to IndexedDB. Supabase Auth stores its own hash.
- The admin app keeps the Auth session in IndexedDB, including the refresh token, so a signed-in laptop can reopen with no network and can replay later.
- Offline use trusts that device. Each replayed function checks `auth.uid()` again.
- When the network returns, the app refreshes the session first. Supabase access tokens expire in about an hour. The refresh token is what makes replay possible after that.
- If the refresh fails, the queue stays on the device until that staff user signs in again. Do not replay the queue with the anon key.
- Signing out clears the Supabase session. It also clears the local snapshot and the queue only after the queue is empty, or after the user confirms in a dialog (with a required checkbox) that pending calls will be discarded. Discarding pending calls does not delete rows already in Supabase.

Patient flows have no Supabase Auth user. `identify_patient` and `find_registration` open a record from the cédula. `identify_patient_by_name` matches a person stored without a cédula, only when the complete name and birth date hit exactly one row. `book_return_visit` takes a new cupo for that person after the old day has passed, or when no day has been given yet, and leaves the chart as it is. The public site cannot book a second place while any cupo for today or later exists. `lookup_registration` and `change_registration_day` also receive the secret code. The function compares the code to a hash and rate-limits attempts. A wrong code does not change the day. When a later cupo exists, `change_registration_day` moves that later row.

## Writes

Every mutation carries an idempotency key generated on the device, or by the patient browser for website writes. The function stores the key with the successful result. Sending the same key and the same arguments again returns the original result and does not create a second registration.

Online admin writes call `supabase.rpc` directly, then refresh the snapshot. If that call times out, the same key and arguments go into the outbox. Replay is then safe if Supabase did receive the first attempt.

Patient writes are online only. A failed patient request shows an error. The patient site does not keep a queue.

Ticket numbers are assigned inside the function that accepts the registration and are not shown. Attention is first come, first served. The client prints a provisional sheet until that response includes the secret code. Two offline desks cannot hand out the same number.

Business failures raise a Postgres exception whose message is JSON the admin UI can show in Spanish. PostgREST surfaces that as a client error. The queue treats it as needs-attention. Connection failures and HTTP 5xx stay pending and retry. A business failure is not stored as the idempotent success, so the same key can succeed later, after staff fix the cause (for example by opening a closed day).

## Conflict rule

Postgres is the authority. Replay is ordered per device and stops at the first call the function rejects for a business reason (day closed, version conflict, patient already registered). That call stays in a needs-attention list. Calls behind it wait. The staff user fixes or discards the blocked call. Network failures retry. Business rejections do not retry forever. A full online cupo is not a staff replay failure.

The cases are listed in [OFFLINE.md](OFFLINE.md).

## Activity history

v1 does not store activity. `audit_log` is empty. A before-insert trigger discards every new row, and migration `20261214230000_drop_activity_log.sql` deletes the rows that were already there. `patient_activity` is gone. The patient file does not show Actividad. Bring the history back only if the owner asks: drop trigger `audit_log_discard_insert`, recreate the read function, and restore the permission key. A separate trigger still rejects `UPDATE` and `DELETE` on `audit_log`.

## Medical files later

The ophthalmic pre-registration, the questions through “Have you had”, is stored on `patients`. It is not a file. The doctor exam and the surgical report are not stored in v1.

`patient_documents` is reserved in the schema and has no v1 screen. When it exists, file bytes go to a private Supabase Storage bucket while online. The table stores metadata only. Document bytes are not written into the admin snapshot.

## Devices and loss

An admin phone or laptop that has opened the app holds a copy of upcoming registrations: names, cédulas, the pre-registration chart, days, and ticket numbers. It also holds a Supabase refresh token. It does not hold secret-code hashes or the service-role key. It may hold a clear secret code only until the confirmed sheet is printed or the staff member leaves that screen, matching [OFFLINE.md](OFFLINE.md).

Treat a lost or shared device as a data exposure. The hospital's operational requirement is a lock on the device itself (passcode or disk encryption). The web app cannot enforce that.

Each admin install generates a `device_id` on first launch and sends it with mutations. The registration row stores that device.

## Configuration

The web app receives only the public project values:

| Name | Use |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | Public anon key. Row access stays closed. Functions do the work |

The service-role key lives only in the staff Edge Function environment. The patient-code pepper lives in Supabase Vault. Neither value is committed, and neither is prefixed with `VITE_`.

The confirmation screen is the delivery mechanism for the code. A later version may email a copy. No email provider is configured, and the registration form does not ask for an address.

## Hosting

Create the Supabase project in South America, São Paulo (`sa-east-1`), so the hospital and the patient site talk to a nearby region. If the hospital later needs the database on its own machine, the move is a self-hosted Supabase project plus a data migration. The app still calls the same functions.

## App shell cache

On a laptop, the service worker caches the admin app's HTML, JS, and CSS so the installed site opens with no network. The APK does not use that cache for its shell. The Android build bundles those files inside the APK, which is why the icon opens with no visit to the website. Patient pages are network-first and show an offline message instead of a saved form. Supabase responses are not cached in the service worker. On every device, the snapshot in Dexie is the offline data.
