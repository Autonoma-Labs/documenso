# Autonoma integration — implementation checklist

Tracks the Autonoma Environment Factory integration on the `autonoma-integration`
branch. Planner artifacts (knowledge base, entity audit, scenarios) live in
`~/.autonoma/documenso/`; the recipe this integration seeds is
`~/.autonoma/documenso/recipe.json`.

## ⚠️ Validation status — read this first

**The integration is written but has not been executed.** The developer asked for
implementation only, with no local execution ("no corras nada"), and said they
would review it when the preview runs. So none of the following was run:

- `npm ci` / `npm run dx:up` (Docker was not started, dependencies not installed)
- the dev server
- `autonoma-planner sdk discover|up|down` against a live endpoint
- any database inspection of created or torn-down rows
- the two-concurrent-instances proof

Everything below marked ⛔ is **implemented from the source but unverified at
runtime**. `recipe.json` carries `"validation": { "status": "pending" }` rather
than `"validated"` for exactly this reason — nothing here should be reported as
green until the preview run exercises it.

The code is grounded in the actual creation paths (each one read and confirmed to
exist at the path the entity audit names, with two stale entries corrected — see
"Deviations"), and uniqueness rules were enumerated from `schema.prisma` rather
than guessed from field names.

## Endpoint

- [x] `POST /api/autonoma` — `apps/remix/server/api/autonoma/autonoma.ts`,
      mounted in `apps/remix/server/router.ts` next to the other API routes.
- [x] Handled through the SDK's Hono adapter (`createHonoHandler`), so HMAC
      verification, teardown-token signing and dependency ordering stay the
      SDK's job.
- [x] `AUTONOMA_SHARED_SECRET` read from the environment and never hardcoded;
      `AUTONOMA_SIGNING_SECRET` added alongside it (the SDK requires a second,
      private secret and rejects the two being equal).
- [x] Route only mounts when both secrets are present, which keeps it dark on
      any deployment that does not set them.
- [x] Both variables documented in `.env.example` and typed in
      `packages/tsconfig/process-env.d.ts`.
- [ ] ⛔ `discover` returns the model schema (unrun).
- [ ] ⛔ A wrong signature is rejected with 401 (SDK-owned, not disabled, unrun).

## Factories

One per entity the entity audit lists as `independently_created: true`
(`factory_count: 7`), which is also the planner's `entityOrder`. All live in
`apps/remix/server/api/autonoma/factories/`.

| Entity | Creation path called | Implemented | ⛔ Verified |
|---|---|---|---|
| `User` | `createUser` (`packages/lib/server-only/user/create-user.ts`) | [x] | [ ] |
| `Organisation` | `createOrganisation` (`packages/lib/server-only/organisation/create-organisation.ts`) | [x] | [ ] |
| `Team` | `createTeam` (`packages/lib/server-only/team/create-team.ts`) | [x] | [ ] |
| `TeamEmail` | inline insert copied from `team.verify.email.$token.tsx` | [x] | [ ] |
| `TeamEmailVerification` | `createTeamEmailVerification` (`packages/lib/server-only/team/create-team-email-verification.ts`) | [x] | [ ] |
| `DocumentData` | `createDocumentData` (`packages/lib/server-only/document-data/create-document-data.ts`) | [x] | [ ] |
| `SiteSettings` | `upsertSiteSetting` (`packages/lib/server-only/site-settings/upsert-site-setting.ts`) | [x] | [ ] |

Side effects that come along for free because the real path runs: bcrypt password
hashing and personal-organisation creation for `User`; global settings, claim,
authentication portal, three internal groups and the owner's member/group-member
rows for `Organisation`; team global settings plus inherited and internal team
groups for `Team`; a random `nanoid(32)` token for `TeamEmailVerification`.

- [x] `_alias` / `_ref` supported — the SDK resolves refs to real primary keys
      before `create` runs; every FK is declared in the factory's `inputSchema`.
- [x] Parents before children — derived by the SDK from the recipe's alias graph.

## Teardown

- [x] Scoped by the tenant root. `Organisation.ownerUserId` and
      `Team.organisationId` are both `onDelete: Cascade`, so deleting the seeded
      user or organisation removes every team, envelope, member, group and audit
      row underneath it — including rows a test created after `up` that were
      never in the recipe.
- [x] Satellite rows cleaned up explicitly. `Organisation` holds the FKs to
      `OrganisationClaim`, `OrganisationGlobalSettings` and
      `OrganisationAuthenticationPortal`, and `Team` holds the FK to
      `TeamGlobalSettings`, so those four are *not* cascaded by the delete. They
      are collected before the delete and removed after
      (`factories/helpers.ts`); without this every run would leak four rows.
- [x] Idempotent — `deleteMany`, plus a `P2025`-tolerant `deleteIfExists`, so a
      row a parent cascade already removed is a success.
- [x] Never touches non-test data — every delete is keyed by an ID this run
      created. `SiteSettings` is the one shared row, and it is restored to its
      previous value rather than deleted when it predated the run.
- [x] The app's own `deleteUser` is deliberately **not** used: it routes through
      `deleteOrganisation`, which *orphans* envelopes onto a service account
      instead of deleting them (test rows would survive teardown) and fires
      Stripe and job-runner side effects that have no business in teardown.
- [ ] ⛔ Verified in the database that rows are gone after `down` (unrun).

## Auth callback

- [x] Returns real `credentials` (`email` + the plaintext password bcrypt-hashed
      by `createUser`) for the first seeded `User`. No placeholder token.
- [x] Matches the repo's own E2E convention — `packages/app-tests/e2e/fixtures/authentication.ts`
      signs in through `POST /api/auth/email-password/authorize`, which is
      exactly what these credentials drive.
- [x] The `User` factory sets `emailVerified`, which that authorize route
      requires before it will issue a session.
- [ ] ⛔ Confirmed a real login succeeds with the returned credentials (unrun).

Session cookies were considered and rejected: the app's session cookie is a
*signed* Hono cookie keyed on `NEXTAUTH_SECRET` (`packages/auth/server/lib/session/session-cookies.ts`),
so handing back a usable cookie means reproducing Hono's signing format exactly.
The credential shape is first-class in the SDK, is what the repo's own tests use,
and cannot silently drift from the auth implementation.

## Recipe

- [x] Written to `~/.autonoma/documenso/recipe.json`, envelope intact, built from
      `scenarios.md`.
- [x] Covers all seven factory entities.
- [x] Every value concrete except the two built-in tokens.
- [x] Uniqueness rules enumerated from `schema.prisma` (not guessed), with a
      token inside a value covered by each one:

| Constraint | Where the token goes |
|---|---|
| `User.email @unique` | `alice+{{testRunId}}@documenso.test` (and Bob, Charlie) |
| `Organisation.url @unique` | `acme-{{testRunShortId}}` |
| `Team.url @unique` | `sales-{{testRunShortId}}`, `legal-{{testRunShortId}}` |
| `TeamEmail.email @unique` | `sales+{{testRunId}}@acme.test` |
| `TeamEmailVerification.token @unique` | generated by the app as `nanoid(32)` — random per call, no recipe token needed |
| `Organisation.customerId @unique` | not set by the recipe; the app generates it per call when billing is enabled |
| `Organisation.organisationClaimId` / `organisationGlobalSettingsId` / `organisationAuthenticationPortalId` `@unique` | generated per call by `generateDatabaseId` |
| `Team.teamGlobalSettingsId @unique` | generated per call by `generateDatabaseId` |
| `TeamEmail.teamId` / `TeamEmailVerification.teamId` `@id` | one row per team; each run seeds its own teams |
| `DocumentData.id` | `@default(cuid())` |

- [ ] ⛔ Full-recipe `up` → DB check → `down` → DB check (unrun).
- [ ] ⛔ Two concurrent instances (`--test-run-id concurrent-a` / `concurrent-b`)
      both up at once (unrun).

### Known singleton: `SiteSettings`

`SiteSettings` cannot be made per-run, and this is a genuine schema constraint
rather than an unfinished item:

- **Table / constraint:** `SiteSettings.id` is the primary key, and
  `ZSiteSettingSchema` (`packages/lib/server-only/site-settings/schema.ts`)
  constrains it to one of three literal constants — `site.banner`,
  `email.blocklist-domains`, `telemetry.installation`. The app reads those exact
  ids.
- **Why it cannot be per-run:** a tokenised id would be rejected by the app's own
  schema and invisible to the UI, so the row would prove nothing.
- **Why concurrent runs still pass:** the creation path is an *upsert*, so a
  second concurrent run updates the shared row rather than violating a
  constraint. Overlapping runs share the banner (last writer wins) instead of
  failing.
- **Why teardown is still safe:** `create` snapshots whether the row existed and
  what it held; `teardown` restores that snapshot, and only deletes the row when
  this run was the one that created it. An operator's real banner is never
  destroyed.

## Deviations from the planner artifacts

Two entity-audit `creation_function` entries were stale; the real path was found
and wired instead, as the spec directs:

1. **`User` → audit said `seedUser`** (`packages/prisma/seed/users.ts`). That is
   test-only seed tooling. The production signup path is `createUser`
   (`packages/lib/server-only/user/create-user.ts`), which produces the same two
   side effects the audit lists (bcrypt hash, personal organisation via
   `createPersonalOrganisation`). `createUser` is used. `emailVerified` and
   `roles` are then applied with a direct update, because the production paths
   for them cannot run headlessly — email verification needs an emailed token,
   and roles are only ever set by seed tooling or admin SQL. This mirrors what
   `seedUser` does inline.
2. **`TeamEmailVerification` → audit said `seedTeamEmailVerification`**
   (`packages/prisma/seed/teams.ts`). A real function exists at
   `packages/lib/server-only/team/create-team-email-verification.ts` and is used
   instead. It also fixes a concurrency hazard: the seed helper derives the
   `@unique` token from `Date.now().toString()`, which collides between runs in
   the same millisecond, while the real path uses `nanoid(32)`.

Two further notes:

3. **`TeamEmail` has no reusable creation function.** The app creates it with an
   inline insert in the loader of
   `apps/remix/app/routes/_unauthenticated+/team.verify.email.$token.tsx`. Per
   the spec that insert is copied into the factory, with the handler's token
   lookup, expiry check and redirect dropped, plus a scoped-delete teardown. It
   is not satisfied by calling the handler over HTTP.
4. **The recipe seeds two teams, where the scenario listed one.** `TeamEmail` and
   `TeamEmailVerification` are both keyed by `teamId` as their primary key, and
   `createTeamEmailVerification` explicitly refuses to run when the team already
   has an email. Realising both entities therefore requires two teams: `Sales
   Team` holds the verified team email, `Legal Team` holds the pending
   verification.
5. **`SiteSettings` data shape.** The scenario asked for `id: global` with
   `{"maintenance": false}`. Neither is representable — see the singleton note
   above — so the recipe seeds the `site.banner` setting with the banner shape
   the app's schema defines.
6. **Bob and Charlie are users, not Acme members.** The scenario listed three
   `OrganisationMember` rows. `OrganisationMember` is `independently_created:
   false` in the audit and is not one of the seven entities it says needs a
   factory — the app only creates it as a side effect of `createOrganisation`
   (for the owner) or through the invite-and-accept flow. So Alice is a member of
   Acme (as its owner/admin) while Bob and Charlie are seeded as real users with
   their own personal organisations. If a scenario needs multi-member
   organisations, the follow-up is an `OrganisationMember` factory built on
   `createOrganisationMemberInvites`; it is deliberately out of scope here rather
   than silently added, since it is beyond the audit and could not be validated.
7. **`TeamEmailVerification` email side effect.** The real function sends the
   confirmation email outside the row's transaction, so an absent SMTP transport
   throws after the row already exists. The factory tolerates exactly that case:
   it re-reads the row, continues if it landed, and rethrows if it did not.

## Ship

- [ ] ⛔ **`package-lock.json` is not updated.** `@autonoma-ai/sdk` and
      `@autonoma-ai/server-hono` were added to `apps/remix/package.json`, but the
      lockfile can only be regenerated by running the package manager, which was
      out of scope for this session. Run `npm install` at the repo root and
      commit the resulting `package-lock.json` before the branch will build.
- [x] Branch `autonoma-integration` cut from `origin/main` before any edit.
- [ ] Committed.
- [ ] Pushed with upstream set.
- [ ] Pull request opened against `main`.
