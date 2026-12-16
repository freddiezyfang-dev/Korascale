# MDH-02 remediation review | 16 December 2026

**Decision requested:** independent acceptance of the updated PR #39. Its base is the amended design in #37 at `1fc01cf`, which depends on #36 at `ea8be7a`. The baseline reviewed for this change was `fe38cab`. The MDH-03A development approval takes effect when the reviewer records acceptance of the new head. All regression data came from synthetic fixtures in disposable local databases.

## Authorization boundary

The previous client accepted an existing database session. A deferred constraint trigger follows the session’s constraint timing. In a native PostgreSQL timing probe on temporary tables, the audit trigger had fired once before the deadline. The deadline passed before commit, and the audit still contained only one firing after commit. This reproduces the timing premise independently of the marketing schema. The finding about the earlier client follows from that result and inspection of its session ownership. The probe did not attempt to persist an unauthorized marketing import on the earlier revision. [PostgreSQL constraint timing](https://www.postgresql.org/docs/current/sql-set-constraints.html)

`createObservationImporter` takes service-controlled connection settings once. Each submission opens a fresh connection as the dedicated ingestion login, uses READ COMMITTED, runs one fixed parameterized statement with a 30-second statement timeout, waits for the database result, and closes the connection. The payload supplies IDs, parser version and serialized rows. The service owns the credentials and exposes only the submit function. The SQL entry point rejects other isolation settings, checks policy at admission and completion, and retains the default deferred, locking recheck for newly accepted imports. Exact replays recheck current policy under locks. A lost response can be retried with the same input. [Trusted service interface](../../scripts/marketing/observation-import.mjs)

| Native regression | Observed outcome |
| --- | --- |
| Caller has an explicit transaction with early constraint evaluation | A separate service submission committed independently. Rolling back the caller's transaction left the same import available for exact replay. |
| Explicit transaction outlives grant or artifact | With deferred checks, commit failed and the new import was absent. |
| Concurrent grant revocation | Both the instrumented SQL-session test and the service-owned import racing a committed revocation rejected the batch. |
| Source disabled or artifact restricted during an open import | Final authorization failed and the transaction left zero imports for its grant. |
| Source disabled, grant revoked, artifact restricted or expired after a successful import | Replaying the exact input failed. |
| Repeatable Read and Serializable | Direct ingestion rejected both isolation settings. Analyst history uses statement snapshots under Read Committed and returns no released history under stronger isolation. |

A final policy lock orders concurrent policy changes. A revocation which obtains the lock later applies to subsequent work. Time can pass between the final clock check and durable commit. A holder of the raw service credential can issue arbitrary transactions within that role’s privileges. PostgreSQL’s trigger cannot establish exact-instant authorization for such a holder. Independent review should verify credential custody and exclusive use of the service before any real collection. The ingestion login still lacks table writes, source enablement and grant administration. [Permission matrix](MDH-02-implementation.md#permissions-and-privacy)

## Trends calendar and provenance

The old window predicate accepted any intersecting period and the weekly path lacked a duration check. Migration 029 now derives the nominal day, week or calendar month in source-local dates. Weekly contracts specify the provider’s weekday anchor, numbered Sunday 0 through Saturday 6. The valid half-open interval is the intersection of that bucket with the inclusive chart window. A clipped first or last interval requires partial completeness and qualified quality. A full-length bucket may still carry partial source coverage. Reviewers must establish the source calendar and effective coverage from the export. An unsupported calendar or ambiguous label requires reconciliation.

Each term has one possible interval per bucket in its chart. This construction excludes overlapping alternatives across batches. A duplicate identity inside a batch rolls back the import. Tests include a Sunday-anchored week, a leap-year February, clipped weekly and monthly edges, invalid dates, incorrect lengths, overlapping and duplicate rows, partial intersections extending outside the window and entirely out-of-window periods.

Receipts preserve the source bucket label and accept an optional original value string. Supply that string when preserving provider display precision or a recognized marker. Tests distinguish a reported zero with decimal display, a blank missing cell and a censored `<1`. Values stay on the registered relative index scale. The digest, source locator and receipt preserve the route back to source formatting. Additional nonblank markers and nonintegral source indices would need a verified contract before promotion.

The rights-filtered analytical row now exposes the source, dataset, series, metric/version, import, grant, artifact ID and digest, method, parser version, revision and source locator of its originating receipt. Authorized stewards can trace corroborating receipts through the existing import and manifest relations. Different approved export labels, formatting, file digests and collection times may corroborate one revision. Dimension evidence references, review citations and a currency conversion citation are excluded from the statistical series key. Member values, classification basis and rule version, currency conversion rate, period, metric version and chart context still affect identity. Registrars must reuse the stable dataset key and reserve report scope and qualifiers for statistical settings.

Different comparison sets and windows remain independent scales. An equivalent sample adds a receipt. A changed sample requires a newer vintage and steward reconciliation and must be qualified to replace a prior Trends value. The prior revision remains available subject to current rights. A newly collected export alone supplies no authority to replace a sample. [Native regression tests](../../scripts/marketing/database.test.mjs)

## Retention and disclosure

| Event | Effect |
| --- | --- |
| Grant revocation | Ends that login’s admission and replay rights for the grant. Existing analytical rights are governed separately. |
| Logical restriction | A dataset restriction hides its observations. An artifact restriction hides revisions originating from it and approved classifications whose own evidence refers to it. |
| Retention expiry | At the start of a new permitted analytical statement, the same filters hide expired evidence. A historic as-of cutoff does not restore present-day rights. |
| Physical deletion | The owner restricts access, drains writers, checks holds, identifies dependent chains, deletes in dependency order and verifies that older values cannot reappear. |
| Backup retention | External copies and backup expiry follow the approved rights policy. Restrict restored copies before allowing readers. |

Tests independently restrict and expire the current revision’s artifact. Current and as-of queries return no replacement value. History retains only the older, still-permitted revision. The sum refuses the incomplete partition. A classification stays hidden even after another visible observation is added to the same series. An already delivered result cannot be recalled, and an in-flight statement has a snapshot. Physical purge remains manual. Internal commercial collection awaits owner approval of the aggregate disclosure and complementary suppression policy. [Deletion procedure](MDH-02-implementation.md#permissions-and-privacy)

## Future Neon compatibility

This is a documentation assessment. The exact fit of a future target remains unverified.

| Item | Assessment and required future evidence |
| --- | --- |
| PostgreSQL version | 029 requires PostgreSQL 15 or newer for unique constraints with `NULLS NOT DISTINCT`. The migration and rollback passed on local PostgreSQL 19.0. Verify the actual target major, then rehearse with the intended managed role. [PostgreSQL 15 release notes](https://www.postgresql.org/docs/15/release-15.html) · [Neon version announcements](https://neon.com/blog/category/changelog) |
| Role creation and scope | The migration creates three named NOLOGIN groups. The migration principal needs effective CREATEROLE, authority over the 028 schema/registry and authority to grant, revoke and later drop the groups. SQL-created service roles can receive explicit grants. Neon console/API roles may have broad administrative membership. Confirm effective privileges as each login. [Neon role management](https://neon.com/docs/manage/roles) |
| Collision and isolation | Roles are shared across databases of a Postgres cluster. Inventory all three role names, memberships, dependent grants and database CONNECT rights on the candidate branch. A second database on a shared branch is insufficient to isolate role creation or deletion. Prefer a newly approved isolated project with no copied production or MDH-01 data, roles or bindings. |
| Apply and reverse | Use a direct connection and stop on error. Verify 028 ownership, 14 exact registry records, untouched reader ACLs and zero observations. A role collision fails the transaction. Rollback uses restricted drops and aborts on external dependencies. Before any reversal, quiesce writers and verify backups and role memberships. Roles granted elsewhere in the cluster require an ownership review. [Migration and rollback procedure](MDH-02-implementation.md#preview-reversal-and-release) |
| Resources | An empty rehearsal writes schema/catalog entries, indexes, 31 dictionary rows and one environment marker. A test run activates compute and adds temporary fixture records, WAL and retained history. Compute depends on active runtime and configured size. Storage depends on row count, widths, indexes and retention. Record proposed limits, time budget and teardown before seeking approval. No hosted cost or capacity was measured. [Neon compute lifecycle](https://neon.com/docs/introduction/compute-lifecycle) |

## Verification and handoff

- Native PostgreSQL passed all 16 named cases. The Node runner counts the enclosing suite as a seventeenth passing test.
- The full unit suite passed 786 tests in 84 files. The PGlite migration test reached its five-second limit under concurrent load. It now uses the neighboring registry test’s 30-second allowance and retains all migration and rollback assertions.
- The optimized Next.js build passed and generated 72 static pages. It used the existing website fallbacks without database credentials. Clean-tree lint passed with 189 existing warnings.
- Standalone typecheck reproduced three baseline errors. TS2345 at `src/app/api/inquiries/route.test.ts:148` concerns Request/NextRequest. TS2540 at `src/lib/inquiries/environment.test.ts:41` concerns read-only NODE_ENV. TS2739 at `src/lib/inquiries/journeyRequestEnrichment.test.ts:9` concerns missing Journey timestamps.
- The migration and rollback preserved all 14 registry records, seeded 31 metric definitions and left operational tables empty before fixtures. The isolated native test cluster was removed after verification.

PR #39 remains stacked on #37. The review submission includes the pending SQL migration and rollback, service-owned ingestion interface, local test harness and acceptance tests, PGlite timeout adjustment and documentation. The next decision belongs to the independent reviewer. MDH-03A has no implementation or pilot data in this change.
