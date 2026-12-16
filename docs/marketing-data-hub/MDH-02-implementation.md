# MDH-02 implementation review

Freddie approved development and disposable local testing on 15 December 2026. Migration 029 is pending. The MDH-01 release is on hold at `ea8be7a`. PR #37 carries the reviewed design at `0b14320` and the approved amendments at `1fc01cf`. The implementation branch targets that amended head. [MDH-01 hosted verification](MDH-01-hosted-verification.md) · [Design](MDH-02-schema.md) · [Observation contracts](MDH-02-contracts.md)

## Physical schema

All persistent relations are in `marketing_hub`. Migration 029 uses PostgreSQL 15+ syntax and requires a database owner authorized to create three cluster-wide group roles. It aborts transactionally on conflicting names. It seeds dictionary definitions and one development-environment marker. Source rows, grants, artifacts and observations have no seed changes.

| Objects | Purpose |
| --- | --- |
| `source_categories`, `source_methods`, `effective_categories`, `effective_methods` | Additional associations and their union with each 028 registry primary value. The registry endpoint continues to read the original table. |
| `database_environment`, `datasets`, `collection_grants` | Owner-selected environment, stable property/report contract and time-limited, revocable grant for one authenticated database login, dataset and method. The steward records the access check and licensing reference. |
| `metric_definitions`, `series`, `series_classifications` | Versioned statistical meaning, approved report members and qualifiers, reviewed analytical classifications with confidence, rule and evidence. The six shared dimensions and the report-specific axes have explicit states. |
| `artifacts`, `imports` | Reviewed digest/edition/passage, access method, source reference, retrieval, publication, vintage, retention and restriction. An import links the grant, artifact and parser version to a deterministic batch digest. |
| `observations`, `observation_revisions`, `observation_receipts` | Stable identity, ordered immutable content and source-row lineage. Composite foreign keys tie all three back to the same dataset. |
| `revision_history`, `observations_as_of(timestamptz)`, `current_observations`, `approved_classifications` | Analyst-readable results and reviewed classifications, filtered for current rights. History includes the withdrawal. An as-of read selects the latest applicable revision before applying withdrawal and access restrictions. |
| `accept_import`, `sum_disjoint_series` | Trusted ingestion entry point and bounded summation over one series. Internal validation routines, four registration triggers and a deferred import trigger enforce the contracts. |

### Metric dictionary V1

The catalog seeds 31 definitions. A verified definition identifies a published statistical method. Every collection still needs its own approved dataset, enabled source, authenticated principal and valid method grant. The SQL catalog contains the unit, basis, numerical domain, rollup rule and methodology reference for each definition. [Migration 029](../../database/migrations/pending/029_marketing_database.sql)

| Family | Version 1 IDs | Initial status |
| --- | --- | --- |
| Market intelligence | `market.foreign_national_border_arrivals`, `market.international_tourist_arrivals`, `market.visa_free_arrivals`, `market.inbound_tourism_expenditure`, `market.average_length_of_stay`, `market.business_purpose_arrivals`, `market.international_airline_capacity` | Proposed pending a publisher-specific definition, population and units. |
| Search intelligence | `trends.relative_interest`, `keyword.monthly_search_volume`, `keyword.average_monthly_search_volume` | Verified platform definitions. Each Trends chart has its own normalization context. Keyword volumes are estimates at the documented provider grain. |
| Search intelligence | `keyword.demand_growth`, `keyword.estimated_cpc`, `keyword.paid_competition`, `keyword.organic_difficulty` | Proposed pending methodology. Growth requires an input series, formula and periods. Paid and organic scores have independent meanings. |
| Website search | `gsc.clicks`, `gsc.impressions`, `gsc.ctr`, `gsc.average_position` | Verified platform definitions. CTR is a fraction. Average position retains its own weighting. |
| Internal commercial | `inquiry.accepted_count`, `inquiry.qualified_count`, `order.confirmed_count`, `business.revenue`, `business.direct_costs`, `business.gross_profit`, `business.customer_acquisition_cost` | Owner-pending. Approval must identify eligibility, aggregate disclosure, attribution and financial policy as applicable. |
| Research evidence | `research.documented_finding` | Proposed. Bind a verified version to an approved publisher, rights basis and precise passage. |
| Website analytics | `ga4.sessions`, `ga4.active_users`, `ga4.web_page_views`, `ga4.event_count`, `ga4.key_events` | Proposed. The owner must verify the property, timezone, web-stream selection, compatible dimensions and attribution settings. |

### Import and query semantics

Register an immutable dataset contract for each approved report shape. Use the same key across equivalent delivery methods. Include the upstream population, methodology, report filters, sorted grouping, calendar, timezone and cadence. Preserve target-language meaning, local equivalents and search platform in the keyword qualifiers. A new definition version, changed population or changed Trends comparison set produces a different series.

The steward admits each series and artifact. A quantitative import row has a registered series UUID, positive source-row locator, ISO start and exclusive end dates, and a measurement. A qualitative row may omit both dates. It refers to a stable assertion key on the series and the precise passage, publisher, language and allowed wording on the manifest. Separate passages can reference the same document digest. The collector submits only approved IDs and the constrained measurement envelope. The parameterized client accepts serialized JSON so a parser can preserve exact decimals. [Ingestion client](../../scripts/marketing/observation-import.mjs)

Identity V1 hashes the PostgreSQL JSONB serialization of source, stable dataset key, upstream ID, methodology, population, calendar, zone, full report scope, metric/version, statistical dimension members, statistical qualifiers and period. Dimension evidence/review references and the currency conversion citation are excluded from the statistical projection. Rate, valuation basis, inferred/observed status and rule version still distinguish series. Preserve these contracts and their registered references when moving data. Collection time, release, value, import method and parser version belong to provenance. Canonical dates and deterministic batch ordering make replays independent of input row order. Each imported identity may occur once per batch. Duplicate identities in one input invalidate the entire transaction.

An exact replay returns the same import. Equivalent content from another approved manifest adds a receipt. Locking the identity row serializes revision assignment. A material change needs a later source vintage than all receipts and a steward-reviewed correction reference. Same-vintage conflicts and stale corrections require reconciliation. A changed period or dimension can be linked to the original through a replacement identity and a withdrawal accepted in the same import. Withdrawal suppresses the former value in current queries. As-of cutoffs use the stored database recording timestamp on committed revisions. They do not reconstruct the historical transaction snapshot of a long-running writer.

Zero, missing, unavailable, undefined, suppressed, censored and withdrawn values have distinct encodings. Numeric intervals retain each endpoint's inclusivity. Completeness and quality are independent fields. A source estimate remains estimated even when the number is integral. A steward-reviewed market manifest can mark a release measured or estimated as the publisher's basis changes. Financial series require currency, valuation period, amount basis, gross/net basis and the rate, date, original currency and source for a conversion.

The summation function accepts a single additive series with one measurement basis, usable exact values and complete, contiguous, disjoint periods. It rejects gaps, overlaps, partial coverage, nonfinal GSC values, ratios and normalized indices. Analysts must request a matching provider aggregate or justify any broader comparison. Source quality flags and evidence stay available alongside each revision. Direct analytical SQL still requires statistical judgment.

### Permissions and privacy

| Principal | Allowed operations |
| --- | --- |
| Existing 028 registry reader | Existing schema usage and registry SELECT. 029 grants this role no access to observations or manifests. |
| `mdh02_analysis` | Read released observations, history, approved classifications, dictionary and effective source associations. Run the as-of and summation functions. |
| `mdh02_ingestion` | Execute `accept_import` under the authorized login. The group has no base-table access, grant administration or source enablement. |
| `mdh02_steward` | Register datasets, methods, series, definitions, reviewed manifests and grants. Set source access flags, revoke grants, restrict assets and review classifications. Accepted observations and revisions are outside its write privileges. |
| Dedicated migration owner | Own schema objects, set the physical environment, manage restricted deletion and run approved migrations. Keep this credential outside the application and ingestion services. |

The new group roles have no login. An operator assigns a separate login to each approved duty. Collection binds to `session_user`; a shared pooled login cannot stand for multiple independently authorized principals. Use a dedicated marketing database and roles with no website customer database access or unrelated inherited grants. Restrict database CONNECT and schema/default privileges during provisioning.

The definer entry point pins its search path. It checks source enablement/configuration/connection, registered method, dataset and manifest scope, login, grant environment, verification, validity and revocation, licensing, restriction and expiry. The supported service owns a new READ COMMITTED connection per call and submits one parameterized autocommit statement. It accepts serialized data and IDs. It never lends the session to the caller. A deferred constraint trigger locks the policy rows and rechecks eligibility at the normal end of that statement's implicit transaction. Once acceptance holds the final policy locks, a competing revocation follows that acceptance. Raw credential holders can control their own transactions. The clock can advance between the final check and durable commit. [Independent review handoff](MDH-02-review-closure.md)

The steward is the trust boundary for upstream methodology, original references, aggregate release and free text. Internal manifests exclude narrative evidence. Inputs have allowlisted aggregate axes, explicit release thresholds and a steward-attested minimum contributor count for disclosed values. The hub has no customer-detail ingestion route. Before internal access, the commercial owner must approve complementary suppression, differencing controls, recipients, and eligible classifications. The aggregate provider must enforce those rules before release. For GSC pages/queries and GA4 campaign fields, approve a sanitized vocabulary and remove sensitive parameters upstream.

**Restriction and deletion.** Restrict the dataset or manifest and revoke the affected grants immediately when rights change. Analyst views exclude restricted and expired originals, including historical reads. Rights expiry hides an original even when later receipts support the same revision. For physical deletion, the data owner records the authorized scope, retention basis and deadline, stops writers and checks legal holds. Under an owner-controlled transaction, enumerate affected identities including linked replacements and corroboration. Remove the affected receipts, revision chains, identities and eligible manifests/imports in foreign-key order. Keep the dataset restricted until a second reviewer confirms that no earlier version can resurface. Remove permitted external copies and expire backup copies according to the approved backup policy. Retain only a rights-permitted deletion audit. Automated purging, raw staging, and per-recipient disclosure decisions require a later approved operating procedure.

### Verification

On a disposable POSIX development machine, install the repository dependencies and make PostgreSQL 15+ `initdb`, `pg_ctl` and `postgres` available through PATH or `PG_BIN`. Run `npm run test:marketing-db`. The harness initializes a temporary cluster with a private Unix socket, disables TCP, uses separate login sessions and removes the cluster on completion. It accepts no database URL or existing data directory. The ordinary `npm test` suite also runs the 028 → 029 → rollback path in PGlite.

| Check | Local review result |
| --- | --- |
| Native PostgreSQL | 16 acceptance cases passed on server version 19.0 from the local embedded test distribution. Tests used actual concurrent sessions, blocking locks, commit-time revocation/expiry, competing inserts, signed-off corrections and withdrawals. |
| Existing website regression and migration smoke test | 786/786 tests passed across 84 files, including the MDH-01 registry API suite. Before implementation the website suite contained 785 tests. |
| Optimized build | `npm run build` succeeded and generated 72/72 static pages without a website or marketing database connection. Existing content fallbacks logged missing website database configuration during static generation. |
| Lint | Clean-tree `npm run lint` exited 0 with 189 pre-existing warnings. Lint before building. In this repository lint also traverses generated Next output if it is present. |
| Standalone typecheck | Exited 2 with the same three diagnostics as the amended design base. Each is listed below. |

1. `src/app/api/inquiries/route.test.ts:148` — TS2345. A test passes a standard Request where the route expects NextRequest.
2. `src/lib/inquiries/environment.test.ts:41` — TS2540. A test assigns to read-only NODE_ENV.
3. `src/lib/inquiries/journeyRequestEnrichment.test.ts:9` — TS2739. The Journey fixture lacks createdAt and updatedAt.

The native suite compares all 14 registry records before and after migration and rollback. It injects an apply failure and a rollback dependency failure to check transactional recovery. It exercises identity replay and corroboration, historical rights filtering, narrow role privileges, scope states, source-specific bounds, controlled summation, detailed GSC groupings, separate GA4 attribution contexts, protected aggregates and traceable evidence. Numerical fixtures exist only inside disposable tests. [Native acceptance suite](../../scripts/marketing/database.test.mjs)

### Preview, reversal and release

1. The authorized verification target for this PR is local. A hosted rehearsal requires operator approval of a new isolated database/project and branch, expected storage/compute, role scope, retention and teardown. The existing MDH-01 Neon preview and its Vercel bindings are reserved for the verified baseline. No additional hosted target has been requested.
2. On an approved target, confirm cluster isolation, PostgreSQL version and dedicated migration owner. Inventory existing grants and role names, take a rights-permitted backup, record the 14 registry rows and apply reviewed 028 if the isolated target is empty and its use is approved. Apply pending 029 once with stop-on-error. Before provisioning any login or granting collection, have the owner set the singleton environment to the approved target. Compare the registry snapshot, dictionary status counts and zero operational row counts. Repeat the role checks with distinct test credentials.
3. To reverse 029, stop ingestion, revoke the collector login's membership, drain sessions, and export/verify any eligible history. The companion transaction drops new views, routines, child tables, domain and its three dedicated roles using restricted drops. An unexpected dependency aborts the entire reversal. Preserve 028 and its existing reader. Validate registry rows and privileges again. Rollback destroys MDH-02 history. Restore approved retained data to a separately reviewed target if needed. [Rollback](../../database/migrations/pending/029_marketing_database.rollback.sql)
4. Keep #36, #37 and this implementation open for independent review. Production release needs explicit owner approval, including the production deployment implications of merging into main. When approved, land #36, retarget #37 to main and recheck its documentation-only diff. After #37 lands, retarget the implementation to main and verify the exact implementation delta. For squash/rebase merges, replay only the child commits onto the new base and repeat the tests before merge. A production migration requires separate explicit target approval. [PR #36](https://github.com/freddiezyfang-dev/Korascale/pull/36) · [PR #37](https://github.com/freddiezyfang-dev/Korascale/pull/37)

### Next development decision

After independent review and owner sign-off, start MDH-03A with one owner-supplied Google Trends interest-over-time CSV. Approve the dataset, market/term or topic set, chart window, category, surface, timezone basis, export rights, retention and policy for sampling revisions. Register the CSV method, verify it, issue its scoped grant and admit the digest and edition. Dry-run the parser, compare every emitted bucket to its source, preserve censored values and partial endpoints, and promote through the trusted transaction only after the review gate. Acceptance requires an exact replay, provenance back to the chart and a separate identity for independently normalized windows. Five years is a proposed research lookback subject to provider availability. [Pilot contracts and account permissions](MDH-03-pilots.md)

MDH-03B remains a later authorized GSC property-day pilot. GA4 needs the reporting property ID, timezone, read permission and metric/dimension compatibility checks. The official stream and proposed `generate_lead` behavior are recorded in the design. MKT-GA4-01 owns website instrumentation. Market methodologies, financial definitions, internal release policies and business-unit mappings remain owner decisions. No provider measurement has been acquired.
