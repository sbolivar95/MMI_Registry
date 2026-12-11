# Architecture

This document locks the tools and the shape of the system. Workflow rules are in [PRODUCT.md](PRODUCT.md). Sync details are in [OFFLINE.md](OFFLINE.md). Tables are in [DATA_MODEL.md](DATA_MODEL.md).

## System

```mermaid
flowchart TD
  patientWeb[PatientSiteNeedsInternet] --> api[ApiAndPostgres]
  adminApp[AdminAppOnDevice] --> snapshot[DownloadedSnapshot]
  adminApp --> outbox[SavedApiCalls]
  snapshot --> offlineWork[SearchRegisterPrintOffline]
  outbox --> replay[ReplayInOrderWhenOnline]
  replay --> api
  api --> refresh[ReplaceSnapshot]
  refresh --> snapshot
```

- The patient site talks only to the API, and only while online.
- The admin app talks to the API when it can. It also keeps a snapshot and a queue of API calls in IndexedDB.
- PostgreSQL is the only shared database. Devices do not sync with each other directly.
- After a successful replay, the device replaces its snapshot with a new download. It does not merge field-by-field.

## Tools

The set is small on purpose. Offline behavior is "download what the desk needs, save the API calls, send them later." A bidirectional sync engine is the wrong weight for that.

| Concern | Tool | Why this one |
| --- | --- | --- |
| Language | TypeScript | One language for UI, API, and the queued-call contracts |
| UI | React, Vite, React Router | Staff UI is React. Patients use the same build with a second route tree |
| Installable admin app | Web app manifest + service worker | Staff install it from the browser onto laptops, phones, and tablets. No app store in v1 |
| On-device data | Dexie on IndexedDB | Snapshot and outbox survive reloads. The service worker caches the app shell only |
| API | Hono | Small HTTP server. Queued calls are ordinary HTTP, which is easy to store and replay |
| Database | PostgreSQL | Source of truth for capacity, tickets, permissions, and the audit log |
| SQL access | Drizzle | Schema lives in the repo next to the migrations |
| Contracts | Zod in `packages/shared` | The admin queue and the API validate the same request bodies |
| Staff sessions | Server-side session, httpOnly cookie | The browser does not store the staff password |

Leave these out of v1:

- PowerSync, RxDB, ElectricSQL, and any other sync product
- React Native, Expo, and a second patient app
- GraphQL (queued calls should be method, path, and JSON body)
- A patient password store

A native wrapper such as Capacitor can wait until an app-store install is actually required. The React UI should not depend on it.

## Repository

Create this layout when the app is scaffolded. Do not create it as part of the docs-only step.

```
apps/web            Patient routes and admin routes
apps/api            Hono routes, session handling, Drizzle
packages/shared     Permission keys, Zod schemas, shared types
```

`apps/web` has two route trees and two layouts:

- Patient layout: `/` and the registration flow. No service-worker data sync.
- Admin layout: `/admin`. This is the installable app. It owns Dexie, the snapshot refresh, and the outbox.

Shared day and registration types come from `packages/shared`. CSS and page structure do not.

## Time

Store instants as `timestamptz` in UTC. Store a service day as a `date` with no time. That date is a Bolivia civil date. Do not derive it by formatting a UTC timestamp, or a registration made in the evening can land on the next day.

Display dates and the snapshot freshness time in `America/La_Paz` with Spanish copy (`es-BO`).

## Staff authentication

- Staff sign in with email and password on the admin app.
- The API sets an httpOnly session cookie. The password is not written to IndexedDB.
- The device also keeps a refresh token in IndexedDB so a laptop that was signed in can reopen offline and can replay calls later. The refresh token is not the password.
- Offline use trusts that device. The server checks the staff identity again when it accepts a replayed call.
- If the refresh token expires while the device is offline, the queue stays on the device and waits until that staff user signs in again. Do not replay the queue as an anonymous client.
- Signing out online clears the session. Signing out also clears the local snapshot and the queue only after the queue is empty, or after the user confirms that pending calls will be discarded. Discarding pending calls does not delete rows already on the server.

Patient flows have no session. Each lookup or edit sends the cédula and the secret code. The API compares the code to a hash and rate-limits the endpoint. Unknown cédula and wrong code return the same response, so the endpoint does not reveal who is registered.

## Authorization

Operational checks go through `hasPermission(user, key)` on the API. The web app may hide a control the user cannot use. Hiding is not the check.

`is_super_admin` is a column on the staff user, true only for the seeded super admin in v1. User creation and permission changes require that flag. There is no permission key that grants this power, so it cannot be given away through the permission screen.

The seed inserts the same operational keys for every staff user, including the super admin, so `hasPermission` stays the only operational check. The key list is in [DATA_MODEL.md](DATA_MODEL.md).

## Writes

Every mutation, online or offline, carries an idempotency key generated on the device (or by the patient browser for website writes). The server stores the key with the result. Sending the same key again returns the original result and does not create a second registration or a second audit row.

Online admin writes go to the API directly, then the device refreshes the snapshot. If that call times out, the same key and body go into the outbox. Replay is then safe if the server did receive the first attempt.

Patient writes are online only. A failed patient request shows an error. The patient site does not keep a queue.

Ticket numbers are assigned inside the server transaction that accepts the registration. The client prints a provisional sheet until that response (or a later snapshot) includes the official number. Two offline desks therefore cannot hand out the same official number.

## Conflict rule

The server is the authority. Replay is ordered per device and stops at the first call the server rejects for a business reason (day full, day closed, version conflict, patient already registered). That call stays in a needs-attention list. Calls behind it wait. The staff user fixes or discards the blocked call. Network failures retry. Business rejections do not retry forever.

The cases are listed in [OFFLINE.md](OFFLINE.md).

## Audit

The API writes the audit row in the same transaction as the change it describes. A replayed call uses the same idempotency key, so the transaction commits once. Client timestamps are recorded as the device reported them. Server timestamps are set by the database. Do not trust the device clock as the order of record. The server timestamp is the order.

## Medical files later

`patient_documents` is reserved in the schema and has no v1 route and no v1 screen. When it exists, uploads go to object storage through the API while online. Document bytes are not written into the admin snapshot.

## Devices and loss

An admin phone or laptop that has opened the app holds a copy of upcoming registrations: names, cédulas, days, and ticket numbers. It does not hold secret-code hashes or password hashes. It may hold a clear secret code only until the confirmed sheet is printed or the staff member leaves that screen, matching [OFFLINE.md](OFFLINE.md).

Treat a lost or shared device as a data exposure. The hospital's operational requirement is a lock on the device itself (passcode or disk encryption). The web app cannot enforce that. The app still avoids keeping staff passwords and secret codes in the clear.

Each admin install generates a `device_id` on first launch and sends it with mutations so the audit log can say which desk acted.

## Configuration

Environment variables, set outside git:

| Name | Use |
| --- | --- |
| `DATABASE_URL` | Postgres connection |
| `SESSION_SECRET` | Staff session signing |
| `CODE_PEPPER` | Extra input to the patient secret-code hash |

Email provider credentials are added only when a provider is chosen. Until then, the confirmation screen is the delivery mechanism for the code.

## Hosting

Production hosting is still an open item in [PRODUCT.md](PRODUCT.md). Keep the API as a normal Node server in front of Postgres so the database can move without rewriting the client. Do not take a dependency on a vendor's sync protocol.

## App shell cache

The service worker caches the admin app's HTML, JS, and CSS so the installed app opens with no network. Patient pages are network-first and show an offline message instead of a saved form. API responses are not cached in the service worker. The snapshot in Dexie is the offline data.
