# Agent rules

Read this file before changing MMI Registry. The product docs under [docs/](docs/) are the source of truth. This file is the short list of rules that are easy to break.

The app is not scaffolded yet. Do not invent a second stack beside [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Invariants

1. **Two surfaces, one web app.** Patient routes and admin routes ship together. They do not share a layout. Patients never see admin screens. Android staff get that same admin UI inside a signed APK. There is no Google Play build and no Apple App Store build.
2. **Patients need internet.** The patient site does not queue writes and does not install an offline copy. If the network is down, say so and leave the form unsent.
3. **Admin devices work from a snapshot plus a queue.** With no network, staff search, register, edit days, and print from the last download. Each write is stored as a Supabase function call. When the network returns, the device refreshes the Auth session, replays those calls in order, then downloads a fresh snapshot. See [docs/OFFLINE.md](docs/OFFLINE.md).
4. **Postgres wins.** Supabase Postgres is the authority for capacity, ticket numbers, and conflicts. A rejected replay stays on the device in a needs-attention list. Do not drop it and do not invent a second ticket number on the client.
5. **Permissions are rows, checked by key.** SQL functions call `has_permission(uid, key)`. The key list lives in [docs/DATA_MODEL.md](docs/DATA_MODEL.md). v1 gives every ordinary staff user the same keys. Only `is_super_admin` may grant or revoke keys. That flag is not itself a grantable key.
6. **The audit log is append-only.** Every change to a patient or to their day writes a row. Nobody updates or deletes log rows. Patient self-service writes a row with the patient as the actor.
7. **UI copy is Spanish (`es-BO`).** Docs and code identifiers stay in English. Format calendar days in `America/La_Paz`.
8. **Do not invent the signup form.** The field list and the rule for a person with no cédula are still open ([docs/PRODUCT.md](docs/PRODUCT.md)). Until they arrive, store identity only. Do not add clinical columns.
9. **Medical files stay out of the offline snapshot.** The reserved `patient_documents` table is not a v1 screen.
10. **Secrets stay out of the bundle and out of git.** The service-role key and the code pepper are not in the web app. Patient secret codes are stored only as a hash. The anon key is public and is not enough to read or write the tables.

## Where to change what

| Change | Update |
| --- | --- |
| Workflow, roles, capacity, who may see a record | [docs/PRODUCT.md](docs/PRODUCT.md), then schema and UI if they follow |
| Tables, keys, audit actions | [docs/DATA_MODEL.md](docs/DATA_MODEL.md) in the same change as the migration |
| What a device downloads or replays | [docs/OFFLINE.md](docs/OFFLINE.md) |
| Layout, type size, print sheet | [docs/UI.md](docs/UI.md) |
| A new library or a new deployable | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first |

## Repo shape to create later

```
apps/web                         React routes for patients and staff
apps/web/android                 Capacitor project that builds the signed APK
supabase/migrations              SQL schema, functions, and grants
supabase/functions/create-staff-user
packages/shared                  Permission keys, RPC names, Zod arguments
```

Queued admin calls must use an RPC name and a Zod schema from `packages/shared`. A call the queue cannot name is not allowed.

## Review checks

- A patient route does not read Dexie and does not register a background sync. It calls only `register_self`, `lookup_registration`, and `change_registration_day`.
- The browser does not insert into business tables. Mutations go through the functions in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- A mutation includes an idempotency key, online or offline.
- A new staff action has a permission key and an audit action, or the docs explain why it has neither.
- Offline search copy follows [docs/OFFLINE.md](docs/OFFLINE.md): a miss on a stale snapshot is not "this person is not registered."
- An offline print is marked provisional until the server assigns the ticket number.
- The Android release is a signed APK. The signing key is not in git. iOS is the website.
