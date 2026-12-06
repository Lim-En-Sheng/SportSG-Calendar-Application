# Supabase authentication rollout

Coach Calendar now signs in using **Full name / SportSync ID** and password. Supabase Auth verifies the password through the `coach-calendar-login` Edge Function. An approved profile supplies the role and existing coach ID. Public directory membership does not create an account.

## Deploy in this order

1. In Supabase Authentication settings, enable the **Email** provider and disable public sign-ups. Email is an internal Supabase identifier only; users do not enter email. Accounts are admin-provisioned, email-confirmed internally, and password resets must be handled by an administrator. Do not send password reset emails to the generated internal addresses.
2. For this existing project, run **supabase/setup-auth.sql** in SQL Editor. It preserves records, creates `coach_calendar_profiles`, replaces the anonymous read/save RPCs, and installs role checks. For a fresh project only, run `setup-demo.sql` first and immediately run `setup-auth.sql`. Do not rerun the anonymous demo setup after migration.
3. On a trusted administrator machine set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the terminal environment. Use the project URL and the server-side service-role key from your project. Never put this key in `src`, a committed file, a `VITE_` variable, or the browser. Do not share it in chat.
4. Run `npm run auth:provision-demo` for a dry run. Then run `npm run auth:provision-demo -- --apply` to create the eight accounts in `supabase/demo-accounts.json`. Existing IDs are skipped without resetting passwords or roles. Remove the service-key environment variable when finished. Every new account has password **SportSG**, for fictional demo data only.
5. Deploy the Edge Function with the Supabase CLI from this repository:

   ```sh
   supabase login
   supabase link --project-ref dbriqiypbwfsswztdidf
   supabase functions deploy coach-calendar-login --no-verify-jwt
   ```

   `verify_jwt = false` is intentional for this login endpoint: it must accept requests before login, then it verifies the supplied password with Supabase Auth. It does not bypass password checking. Supabase supplies the Edge Function's `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` secrets; do not expose them to the app.
6. The default allowed origins are `http://localhost:5173` and `https://sport-sg-calendar-application.vercel.app`. For other previews or domains, configure the function secret `COACH_CALENDAR_ALLOWED_ORIGINS` as a comma-separated list of exact trusted origins. No wildcard origins.
7. Test `DEMO-admin`, `DEMO-head`, and `DEMO-c2`, each with `SportSG`. A unique full name works too. Duplicate names require the ID. Confirm refresh, logout and role permissions. Then push/deploy the web application to Vercel. No real accounts or live migrations were run by the local implementation.

## Initial accounts

| Name | Temporary ID | Role | Existing coach record |
|---|---|---|---|
| Admin | DEMO-admin | Admin | None |
| Maya Chen | DEMO-head | Head Coach | Name matches existing head-coach programmes |
| Marcus Tan | DEMO-c1 | Assistant Coach | c1 |
| Ryan Coo | DEMO-c2 | Assistant Coach | c2 |
| Priya Nair | DEMO-c3 | Assistant Coach | c3 |
| Aisyah Rahman | DEMO-c4 | Assistant Coach | c4 |
| Sarah Koh | DEMO-c5 | Assistant Coach | c5 |
| Danish Hakim | DEMO-c6 | Assistant Coach | c6 |

These IDs are placeholders, not verified SportSync IDs. To replace one, update `sportsync_id` in its existing profile as an administrator; preserve `id` and `coach_id` to retain history. Users cannot edit their profiles or roles. Disable an account by setting `active = false`; the database denies future reads and saves even with a cached session.

## Access boundaries

- Anonymous clients cannot read or save app records. Only active, provisioned profiles may call the RPCs.
- All approved demo accounts still receive the shared application snapshot. This phase enforces **write permissions**, not per-coach read privacy. Do not put sensitive personal information into this shared demo. Per-role/per-coach read filtering requires a separate data-loading refactor.
- Admin manages programmes, reports and shared records. Profiles are managed through trusted server tooling, not the browser.
- Assistant coaches can change their own availability, attendance drafts, append their own submissions and create pending change requests. They cannot assign coaches or approve requests.
- Head coaches can change assignments, attendance and request decisions for programmes whose head-coach name matches their profile. Existing submissions and programme definitions are protected.
- Existing audit entries cannot be rewritten by coaches; new audit actors are stamped from the authenticated profile.
- Login is limited to ten attempts per identifier and per client address in fifteen minutes. Password errors do not reveal which part of a login was invalid.
- `SportSG` is a shared demo password, not proof of a real coach's identity. Before real use, assign individual passwords, add recovery/onboarding and implement read privacy.

## Local development and checks

`VITE_DATA_MODE=local` is the isolated offline fixture mode. It retains the account selector, never reads/writes cloud data, and is not production authentication. Do not deploy with that setting.

```sh
npm run build
npm run lint
npm run test:auth:database
npm run test:auth:browser
```

Database tests use local PostgreSQL through PGlite. Auth browser tests mock all Supabase HTTP and Realtime calls; they do not create accounts or modify the real project. The Edge Function must also be smoke-tested after deployment because the local frontend tests do not execute the hosted function.

## Admin coach account settings

Admin -> Coaches -> Coach account settings supports adding assistant/head coach accounts and editing SportSync IDs. Existing auth UUIDs and coach record IDs remain unchanged when editing a login ID, preserving linked records. New assistant accounts get a linked coach record; head coaches are associated with programmes by their full name. The initial password is editable and defaults to SportSG for testing. New accounts do not automatically enter the static demo-login suggestion list; type their ID to sign in.

Before using the controls:

1. Run `supabase/setup-account-management.sql` in Supabase SQL Editor after the auth setup. It preserves existing records and installs a server-only transaction for profile/coach changes.
2. From the project folder, deploy:

   ```powershell
   npx.cmd supabase functions deploy coach-calendar-accounts --project-ref dbriqiypbwfsswztdidf --no-verify-jwt --use-api
   ```

3. Deploy the updated frontend when ready. Sign in as Admin and open Coaches. Create a test coach, sign in with its ID and password, then update its ID and verify the new ID works with the same password.

The function verifies the caller's Supabase token and active Admin profile for every action. The SQL function is callable only by the server role and rechecks the Admin profile. No service key is sent to the browser. Coach/profile insertion is transactional; if it fails, the server attempts to remove the newly created Auth user. Shared data must have been initialised before adding accounts (save a programme first on a new empty installation). The migration increments the shared revision, so concurrent stale saves are rejected instead of overwriting newly created coaches.

Checks: `npm run test:accounts:database` and `npm run test:auth:browser`. Browser tests mock the account service; smoke-test the hosted function after deployment.

### Editing coach details

Admin -> Coaches -> Edit coach now supports full name, SportSync ID, Head Coach/Assistant Coach role, and Active/Inactive status. Passwords remain unchanged. Existing assignments are retained when changing roles or disabling access; review ongoing programme assignments separately. Renaming a head coach updates matching programme references; renaming an assistant updates their linked coach record. Moving a head coach to Assistant Coach creates a linked coach record if needed; subsequent role changes reuse it. Admin accounts can have their name/ID edited here, but their role and active status are protected.

To enable this update, rerun the updated `supabase/setup-account-management.sql`, redeploy `coach-calendar-accounts` using the command above, then deploy the frontend. Existing users should refresh or sign in again to load their updated profile. Database permissions enforce inactive status immediately on subsequent requests.
