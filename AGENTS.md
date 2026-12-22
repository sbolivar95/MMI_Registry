# Agent rules

Read this file before changing MMI Registry. The product docs under [docs/](docs/) are the source of truth. This file is the short list of rules that are easy to break.

Do not invent a second stack beside [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The app lives in `apps/web`, `supabase/`, and `packages/shared`.

## Invariants

1. **Two surfaces, one web app.** Patient routes and admin routes ship together. They do not share a layout. Patients never see admin screens. Android staff get that same admin UI inside a signed APK. There is no Google Play build and no Apple App Store build.
2. **Patients need internet.** The patient site does not queue writes and does not install an offline copy. If the network is down, say so and leave the form unsent.
3. **Admin devices work from a snapshot plus a queue.** With no network, staff search, register, edit days, and print from the last download. Each write is stored as a Supabase function call. When the network returns, the device refreshes the Auth session, replays those calls in order, then downloads a fresh snapshot. See [docs/OFFLINE.md](docs/OFFLINE.md).
4. **Postgres wins.** Supabase Postgres is the authority for capacity, ticket numbers, and conflicts. A rejected replay stays on the device in a needs-attention list. Do not drop it and do not invent a second ticket number on the client.
5. **Permissions are rows, checked by key.** SQL functions call `has_permission(uid, key)`. The key list lives in [docs/DATA_MODEL.md](docs/DATA_MODEL.md). v1 gives every ordinary staff user the same keys. An enabled super admin always passes every key. Only `is_super_admin` may grant or revoke keys. That flag is not itself a grantable key.
6. **Activity history is not in v1.** The patient file does not show Actividad. `audit_log` stays empty: a trigger discards inserts, and the migration deletes rows already stored. Add the history back only if the owner asks.
7. **UI copy is Spanish (`es-BO`).** Docs and code identifiers stay in English. Format calendar days in `America/La_Paz`.
8. **The signup form is the ophthalmic chart through “Have you had”.** That field list is in [docs/PRODUCT.md](docs/PRODUCT.md) and [docs/MEDICAL.pdf](docs/MEDICAL.pdf). Do not add the doctor exam or the surgical report to the patient form. Creating a record asks for the cédula first. Staff may also look up the complete name. A person with no cédula can still register. A return visit does not overwrite the chart from the public site. Do not add clinical columns beyond that pre-registration.
9. **Medical files stay out of the offline snapshot.** The reserved `patient_documents` table is not a v1 screen.
10. **Secrets stay out of the bundle and out of git.** The service-role key and the code pepper are not in the web app. Patient secret codes are stored only as a hash. The anon key is public and is not enough to read or write the tables.

## Where to change what

| Change | Update |
| --- | --- |
| Workflow, roles, events, capacity, who may see a record | [docs/PRODUCT.md](docs/PRODUCT.md), then schema and UI if they follow |
| Tables and keys | [docs/DATA_MODEL.md](docs/DATA_MODEL.md) in the same change as the migration |
| What a device downloads or replays | [docs/OFFLINE.md](docs/OFFLINE.md) |
| Layout, type size, print sheet, visual identity | [docs/UI.md](docs/UI.md) |
| A new library or a new deployable | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first |

## UI on every new screen

Read [docs/UI.md](docs/UI.md) before adding or changing a screen. Reuse the CSS variables in `apps/web/src/styles.css` and the components in `apps/web/src/ui`. Do not invent a second palette, type scale, or control style.

When a screen is new or restyled:

- Keep patient routes and admin routes on separate layouts. Do not put a staff control on a patient route, except the small `Acceso del personal` link on the start page.
- Use the MMI navy and aqua tokens. Body text stays dark on a light surface. Color is not the only way to show state.
- Patient type is at least `1.25rem` with a primary action at least `3.5rem` tall. Admin type may be denser; touch targets stay at least `2.75rem`.
- Every control has a visible label. Placeholders do not replace labels. Show keyboard focus. Keep one `h1`.
- Patient errors appear next to the field and again in one summary. Offline and print copy follow [docs/UI.md](docs/UI.md) and [docs/OFFLINE.md](docs/OFFLINE.md) word for word.
- Check a phone width, a tablet width, and a laptop width. Check the offline or print state when that screen has one.

## Repo shape

```
apps/web                         React routes for patients and staff
apps/web/android                 Capacitor project that builds the signed APK
supabase/migrations              SQL schema, functions, and grants
supabase/functions/create-staff-user
supabase/functions/manage-staff-user
packages/shared                  Permission keys, RPC names, Zod arguments
```

Queued admin calls must use an RPC name and a Zod schema from `packages/shared`. A call the queue cannot name is not allowed.

## Review checks

- A patient route does not read Dexie and does not register a background sync. It calls only `list_open_days`, `identify_patient`, `identify_patient_by_name`, `register_self`, `book_return_visit`, `find_registration`, `lookup_registration`, and `change_registration_day`. `identify_patient` and `find_registration` open a record from the cédula. `identify_patient_by_name` matches a person without a cédula. `register_self` may save the chart with no visit day. `book_return_visit` is online-only and does not rewrite the chart. The public site does not call `book_follow_up`, `assign_visit_day`, `mark_attended`, `staff_change_registration_day`, or `list_patients`. Changing the day still requires the secret code through `lookup_registration`. Consulting and printing do not.
- The browser does not insert into business tables. Mutations go through the functions in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- A mutation includes an idempotency key, online or offline.
- A new staff action has a permission key, or the docs explain why it has none. Do not store an activity row until the owner asks.
- Offline search copy follows [docs/OFFLINE.md](docs/OFFLINE.md): a miss on a stale snapshot is not "this person is not registered."
- An offline print is marked provisional until the server accepts the registration. Sheets do not show a queue number.
- The Android release is a signed APK. The signing key is not in git. iOS is the website.
- A new screen uses the shared MMI tokens and `apps/web/src/ui` components, keeps the two layouts apart, and still meets the type, contrast, label, focus, and touch-target rules in [docs/UI.md](docs/UI.md).
