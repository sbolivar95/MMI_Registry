# MMI Registry

MMI Registry is a lightweight patient registry for one hospital in Bolivia. It replaces the paper list of who is coming on which day.

Version 1 does four things:

- A patient with internet opens the site and registers. A visit day is optional and can be given later.
- Staff can register a patient as well, with or without a visit day.
- Staff search for the patient at the hospital and print a one-page sheet.
- Each admin laptop, phone, and tablet keeps a downloaded copy and can keep working with no network. Saved Supabase calls go to the database when that device is online again.

Patients use a website. Staff on a laptop use that same site. Staff on an Android phone or tablet install a signed APK of the admin app, with no app store. The documents under `docs/` are the source of truth when code and docs disagree.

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
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Tables and permission keys |
| [docs/OFFLINE.md](docs/OFFLINE.md) | Snapshot, queued Supabase calls, and conflicts |
| [docs/UI.md](docs/UI.md) | Patient site, admin app, and the printed sheet |

If two docs disagree: [docs/PRODUCT.md](docs/PRODUCT.md) wins for workflow, [docs/DATA_MODEL.md](docs/DATA_MODEL.md) wins for schema, [docs/OFFLINE.md](docs/OFFLINE.md) wins for sync, and [docs/UI.md](docs/UI.md) wins for the interface. Update the losing doc in the same change.

## Run the web app

```bash
npm install
cp .env.example apps/web/.env
npm run dev
```

`apps/web/.env` already points at the MMI Supabase project. Restart `npm run dev` after pulling it, because Vite reads that file only at startup. The value there is the publishable key, which the website can use. It cannot create tables.

The project does not have the registry tables yet. In the Supabase SQL editor, run `supabase/migrations/20261211180000_init.sql`, then store the code pepper and mark the first staff account as super admin:

```sql
select vault.create_secret('replace-with-a-long-random-string', 'code_pepper');

insert into public.staff_profiles (id, email, display_name, is_super_admin)
values ('auth-user-uuid', 'admin@hospital.example', 'Super admin', true);

insert into public.user_permissions (user_id, permission_key, granted_by)
select 'auth-user-uuid', key, 'auth-user-uuid' from public.permissions;
```

Create that Auth user in the Supabase dashboard first, with the same id. Apply `supabase/migrations` before signing in.

## Android APK

The release file is a signed APK, not a Play Store bundle. After the Android SDK is installed:

```bash
npm run build -w mmi-web
cd apps/web
npx cap add android
npx cap sync android
```

Set `android:allowBackup="false"` in the generated manifest, then build the release APK with the hospital's signing key. The key stays out of git. iPhones use the website.
