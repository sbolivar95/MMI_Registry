# MMI Registry

MMI Registry is a lightweight patient registry for one hospital in Bolivia. It replaces the paper list of who is coming on which day.

Version 1 does four things:

- A patient with internet opens the site, registers, and picks an open day.
- Staff can register a patient as well.
- Staff search for the patient at the hospital and print a one-page sheet.
- Each admin laptop, phone, and tablet keeps a downloaded copy and can keep working with no network. Saved Supabase calls go to the database when that device is online again.

Patients use a website. Staff on a laptop use that same site. Staff on an Android phone or tablet install a signed APK of the admin app, with no app store. The app is not scaffolded yet. These documents are the source of truth for the build.

## Stack

| Piece | Choice |
| --- | --- |
| Language | TypeScript |
| Web | React, Vite, React Router |
| Laptop admin | Website, with a browser install option |
| Android admin | Signed APK built with Capacitor. No Play Store |
| Device storage | Dexie (IndexedDB) |
| Backend | Supabase (Postgres, Auth, SQL functions) |
| Schema | SQL migrations in `supabase/migrations` |
| Contracts | Zod, in a shared package, for queued function arguments |
| Staff auth | Supabase Auth |
| Patient return | Cédula plus a secret code (no password) |

Dates shown to people are Bolivia civil dates (`America/La_Paz`).

## Docs

| Doc | What it decides |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Rules that later changes have to keep |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Workflows, roles, and open questions |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, auth, and how sync fits together |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Tables, permission keys, and the audit log |
| [docs/OFFLINE.md](docs/OFFLINE.md) | Snapshot, queued Supabase calls, and conflicts |
| [docs/UI.md](docs/UI.md) | Patient site, admin app, and the printed sheet |

If two docs disagree: [docs/PRODUCT.md](docs/PRODUCT.md) wins for workflow, [docs/DATA_MODEL.md](docs/DATA_MODEL.md) wins for schema, [docs/OFFLINE.md](docs/OFFLINE.md) wins for sync, and [docs/UI.md](docs/UI.md) wins for the interface. Update the losing doc in the same change.
