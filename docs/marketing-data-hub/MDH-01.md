# MDH-01 · Data source registry

The registry answers which sources KoraScale intends to use, how access would work, and which sources have actually been verified. It contains metadata only. All 14 initial records are disabled, unconfigured and pending verification.

## Repository baseline

Review base on 2026-12-15 was `freddiezyfang-dev/Korascale` main at `10ff545` (PR #35). The prior changes canonicalized Journey proposed snapshots (`391208d`) and made revision publishing authoritative (`a10914b`). The existing local website checkout was on `fix/pr-j5c3-proposed-snapshot-canonicalization` with deleted image files in its worktree. Development started from clean main on `feat/mdh-01-data-source-registry`.

| Area | Verified from the repository |
| --- | --- |
| Application and persistence | Next.js App Router, React, TypeScript, Node and PostgreSQL. The website uses `pg` and environment-provided Neon/Postgres URLs. SQL migrations cover users, admin sessions, articles, journeys, experiences, accommodations, bookings, inquiries and orders. Prisma models cover a subset. This inventory describes source-controlled schema. |
| Migrations | Numbered SQL in `database/migrations`. Pending changes and companion rollbacks go in `pending/`. Build and startup have no migration hook. The init script runs 001 only. |
| Admin access | `enforceAdminRead` verifies the session cookie through the website database and requires the admin role. Article and Journey revision read routes use this guard. Write routes additionally apply same-origin checks. |
| Revisions | Article migrations 019/020/024 and the SEO submission, admin review and publish code manage Article revisions. Pending migration 027 and the Journey repository, dry-run, review and publish code manage Journey revisions. MDH-01 adds a separate read route. |
| Environments | Website DB selection comes from environment variables. Journey CLI/environment and admin bootstrap code include environment/write checks. Vercel preview and production bindings are managed outside Git. Verify preview DB identities through the provider before using a hosted environment. |
| GSC and GA4 | The root layout contains a Google site-verification meta tag. The repository search found no Search Console reporting client, GA4 reporting client or GA4 collection tag. Live property access, tags managed elsewhere, and provider configuration are unverified. |
| Scheduling | `vercel.json` sets function durations. No Vercel cron entry, checked-in workflow schedule, queue worker or marketing collection job was found. External schedules are unverified. |

## Schema and source lifecycle

Migration 028 creates `marketing_hub.data_sources` and three types in a dedicated marketing database. `source_id` is a stable lowercase key. One primary research category can be assigned per source. The SQL enum contains all ten requested categories. The enum and the nullable record dimensions can be reused independently by later datasets.

| Columns | Meaning |
| --- | --- |
| `source_name`, `description`, `source_category`, `official_source_url` | Catalog identity and provenance. Use a public HTTPS source page. The competitor group and internal source have no single public source URL. |
| `integration_method`, `authentication_requirements` | Intended access path and human-readable access requirements. The five methods are official API, public research, CSV import, manual entry and internal database. |
| `configuration_status`, `connection_status`, `last_verified_at` | Configuration records whether setup is complete. A configured source can await verification. Set connected only after a successful authorized check, recording its timestamp. Failed identifies an observed failure. A historical verification time can remain after a later failure. |
| `supported_markets`, `supported_languages`, `available_metrics` | Nullable lists for verified coverage and metric identifiers. These lists contain no metric values. |
| `update_frequency`, `expected_data_latency`, `historical_data_availability` | Source-specific cadence, delay and accessible history, recorded after verification. |
| `cost_category`, `usage_and_licensing_restrictions` | Verified cost classification and permitted usage. A null restriction is unknown. It grants no permission to collect or redistribute. |
| `enabled`, `last_attempted_collection`, `last_successful_collection`, `error_status` | Operator enablement, latest collection attempt and success, and a bounded error code. Registration and verification do not set a collection time. |

`marketing_hub.record_classification` is a PostgreSQL composite type with geography, language, time period (`daterange`), customer segment, product, channel and business unit. The two known units are `korascale_leisure` and `korascale_business`. A null field records unknown scope. An observation's scope must come from evidence for that observation. For example, a Chinese publisher alone does not establish traveler origin or business unit.

An authorized maintainer can register a source by inserting a unique `source_id`, `source_name`, `description` and `integration_method` using the development database owner. All other columns have safe defaults or allow null. Registration is manual in MDH-01. Store tokens, keys and passwords in an environment secret store. Use only public metadata in text columns, including descriptions and access notes.

## Preview setup

1. Select an empty development or preview marketing database and confirm its identity in the provider. Use a dedicated non-owner login for registry reads. Select a separate development website database with the existing admin session infrastructure for sign-in. Keep both bindings scoped to local development or Vercel Preview.
2. Apply the pending SQL once with an owner connection. The example uses a local libpq service named `mdh_preview_owner` configured by the operator. Keep its credentials outside the repository.

   ```sh
   psql -X 'service=mdh_preview_owner' -v ON_ERROR_STOP=1 -f database/migrations/pending/028_marketing_data_source_registry.sql
   ```

   The transaction stops on an existing schema. On failure, inspect the target and the error before retrying. The seed and schema commit together.

3. As owner, grant the preview reader access. The example assumes an existing login named `mdh_registry_reader` with CONNECT on this database, no inherited writer privileges and no website data privileges.

   ```sql
   GRANT USAGE ON SCHEMA marketing_hub TO mdh_registry_reader;
   GRANT SELECT ON marketing_hub.data_sources TO mdh_registry_reader;
   ```

4. Set server-only `MARKETING_REGISTRY_DATABASE_URL` to the reader's connection string in the preview secret store. Use provider-supported verified TLS for remote connections. Website admin authentication uses its existing development DB binding. Keep the marketing owner URL out of the app environment.
5. Run `npm ci`, `npm test` and `npm run dev:stable`. Sign in with a development admin, then open `http://localhost:3001/api/admin/marketing-data-sources` in that browser. Expect HTTP 200 with `{ "ok": true, "sources": [...] }`. Confirm 14 sources in ID order, including disabled entries. The response uses private, no-store caching.
6. Open the same route in a signed-out browser for 401, and with a valid session whose website role has been downgraded to ordinary user for 403. POST returns 405. With the marketing binding missing, an authorized GET returns 503 with `REGISTRY_UNAVAILABLE`. Check the preview binding, reader grants and migration state. The endpoint uses a fixed column list and never substitutes a customer database for a missing registry URL.

The registry schema revokes PUBLIC access. It has no customer foreign keys, queries or copies of inquiry/order rows. Using the existing website session guard still requires the usual website authentication database. Keep source-specific access and licenses unconfigured until the operator verifies them.

## Tests and reversal

`npm test` runs the existing unit suite, route authorization/response tests and the migration tests. The SQL tests run the actual migration, read query, registration, constraints, reader grants, rollback and reapplication on an in-memory PostgreSQL build (PGlite). They need no database credentials.

To reverse the migration on a disposable or backed-up development target, use the same owner service with `028_marketing_data_source_registry.rollback.sql`. Reversal deletes all registry definitions and their stored configuration in the table. The rollback uses RESTRICT and a single transaction so an unexpected dependency aborts the operation. Remove the preview secret and reader login separately if the preview is retired.
