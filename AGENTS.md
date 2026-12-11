# Agent rules

Read this file before changing MMI Registry. The product docs under [docs/](docs/) are the source of truth. This file is the short list of rules that are easy to break.

The app is not scaffolded yet. Do not invent a second stack beside [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Invariants

1. **Two surfaces, one web app.** Patient routes and admin routes ship together. They do not share a layout. Patients never see admin screens.
2. **Patients need internet.** The patient site does not queue writes and does not install an offline copy. If the network is down, say so and leave the form unsent.
3. **Admin devices work from a snapshot plus a queue.** With no network, staff search, register, edit days, and print from the last download. Each write is stored as the API call. When the network returns, the device replays those calls in order, then downloads a fresh snapshot. See [docs/OFFLINE.md](docs/OFFLINE.md).
4. **The server wins.** Postgres is the authority for capacity, ticket numbers, and conflicts. A rejected replay stays on the device in a needs-attention list. Do not drop it and do not invent a second ticket number on the client.
5. **Permissions are rows, checked by key.** Call `hasPermission(user, key)` for operational actions. The key list lives in [docs/DATA_MODEL.md](docs/DATA_MODEL.md). v1 gives every ordinary staff user the same keys. Only `is_super_admin` may grant or revoke keys. That flag is not itself a grantable key.
6. **The audit log is append-only.** Every change to a patient or to their day writes a row. Nobody updates or deletes log rows. Patient self-service writes a row with the patient as the actor.
7. **UI copy is Spanish (`es-BO`).** Docs and code identifiers stay in English. Format calendar days in `America/La_Paz`.
8. **Do not invent the signup form.** The field list and the rule for a person with no cédula are still open ([docs/PRODUCT.md](docs/PRODUCT.md)). Until they arrive, store identity only. Do not add clinical columns.
9. **Medical files stay out of the offline snapshot.** The reserved `patient_documents` table is not a v1 screen.
10. **Secrets stay out of git.** No passwords, session secrets, code peppers, or connection strings in the repo. Patient secret codes are stored only as a hash.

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
apps/web            React routes for patients and staff
apps/api            Hono API and Drizzle schema
packages/shared     Permission keys and Zod request schemas
```

Queued admin calls and the API must share those Zod schemas. A path or body the queue cannot name is not allowed.

## Review checks

- A patient route does not read Dexie and does not register a background sync.
- A mutation includes an idempotency key, online or offline.
- A new staff action has a permission key and an audit action, or the docs explain why it has neither.
- Offline search copy follows [docs/OFFLINE.md](docs/OFFLINE.md): a miss on a stale snapshot is not "this person is not registered."
- An offline print is marked provisional until the server assigns the ticket number.
