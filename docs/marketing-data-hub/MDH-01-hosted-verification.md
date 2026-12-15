# MDH-01 · Hosted preview verification

**Closure status on 2026-12-15: open.** The owner selected Vercel project `my-travel-web` for a Preview binding limited to `feat/mdh-01-data-source-registry`. Both Vercel build checks succeeded. Hosted registry behavior and database contents still require runtime evidence.

## Reviewed commit and checks

| Item | Observed result |
| --- | --- |
| GitHub | PR #36 open and unmerged. Head `ea8be7a2ca82531d9077623cb3096357970bc044`, branch `feat/mdh-01-data-source-registry`, base `main`. The working tree on the review branch was clean at initial inspection. |
| Selected Vercel project | `my-travel-web` status success at this SHA. [Deployment record](https://vercel.com/freddiezyfang-devs-projects/my-travel-web/21w6bqNe6WkTbQHrfoR124fVeuBb) |
| Other Vercel project | `korascale` status success at the same SHA. The operator selected the other project for configuration. [Deployment record](https://vercel.com/freddiezyfang-devs-projects/korascale/3MxWELrSpVwnCAUXXyLJZKhFj3fs) |
| Preview database | No explicitly approved provider project/branch/database identity supplied. The Neon CLI reported an expired DEFAULT session and could not list projects. This run created no database or role and applied no migration. |
| Preview environment | Vercel CLI rejected the stored token during identity verification. This checkout has no project link or Vercel token environment binding. Remote bindings could not be inspected. This run made no environment changes or deployments. |
| Application identity | A working application-admin session and a valid non-admin session on a confirmed isolated **website auth** database are required for the authenticated checks. Vercel access alone does not establish either role. |

[Reviewed PR](https://github.com/freddiezyfang-dev/Korascale/pull/36) · [Selected hosted registry endpoint](https://my-travel-web-git-feat-mdh-0-54ccd4-freddiezyfang-devs-projects.vercel.app/api/admin/marketing-data-sources)

## Hosted runtime evidence

Unauthenticated curl probes used the PR branch aliases and the exact registry path. On both aliases the network connection timed out (curl exit 28, HTTP 000). No response reached the client. In particular, 000 supplies no evidence for an HTTP status or an authorization decision.

| Case | Required observation | Hosted result |
| --- | --- | --- |
| Admin GET with reader configured | 200, application JSON, exactly the 14 registered source IDs from migration 028, no duplicates, private/no-store | Pending approved database, reader, binding, network access and preview admin |
| Signed-out GET | 401 with application error `UNAUTHENTICATED` | Attempted; transport timeout |
| Valid non-admin session GET | 403 with application error `FORBIDDEN` | Pending reachable preview and isolated application session |
| Empty POST | 405 from the application route | Attempted; transport timeout |
| Admin GET with marketing binding absent | 503 with `REGISTRY_UNAVAILABLE` while website session auth works | Pending a controlled unbound Preview and preview admin |
| Source states | All 14 disabled, unconfigured and pending verification; no verification or collection timestamps | Confirmed previously on disposable databases only. Hosted rows unobserved. |

The earlier local HTTP exercise returned 200, 401, 403 and 405 using two disposable databases. Repository tests cover the missing marketing URL and generic 503 response separately. A successful Vercel build cannot establish target database identity, runtime secrets or live rows.

## Operator actions to close

1. Identify or approve a specific **empty marketing preview** target by provider account/project, branch and database. For a new target, confirm a no-charge plan and approve the proposed name. Use an empty database independent of production customer data; a clone containing production customer rows is unsuitable. Reauthenticate Neon through its CLI or a connected account. Supply owner access through a secret store or local service profile. Keep secrets out of chat, Git and logs.
2. Restore Vercel operator access for the selected team/project with Preview variable and preview redeploy permissions. Confirm the website auth binding is isolated. Use a reachable network and, when required, normal Vercel Deployment Protection access. Keep Vercel identity and the application session separate.
3. Verify project, branch, database name and owner through the provider. On that exact target, compare `current_database()` and `current_user` with the selection, and check the expected absence of `marketing_hub`. An existing schema requires reconciliation with 028 before proceeding. Apply only the reviewed 028 SQL as owner, following the [migration and grant instructions](MDH-01.md#preview-setup).
4. Provision a dedicated login with CONNECT to the marketing database, USAGE on `marketing_hub` and SELECT on `marketing_hub.data_sources`. Confirm it has no ownership, elevated role membership, writer privileges, schema creation privileges or access to website customer records. Test SELECT using that actual login. Verify effective INSERT, UPDATE, DELETE and TRUNCATE privileges are false, for example with individual `has_table_privilege` checks. Keep the owner credential out of Vercel.
5. Verify missing-configuration behavior **before** installing the branch reader binding if the reviewed preview is confirmed unbound. Otherwise use a separate disposable Preview deployment of the same SHA with the marketing binding intentionally absent. Check effective inherited Preview variables as well. Verify the website admin session independently using an existing protected read endpoint, then call the registry. Record the deployment ID, confirmed absence and the sanitized 503 response. The route can return the same code for other failures.
6. Add server-side `MARKETING_REGISTRY_DATABASE_URL` via secret entry for **my-travel-web → Preview → feat/mdh-01-data-source-registry**. Confirm target metadata without displaying the value. Redeploy only that Preview at the reviewed SHA and check the immutable deployment identity.
7. Use the existing preview admin and an ordinary user with a valid server session. The current admin login flow rejects ordinary users at login. An operator can create a disposable test-admin session on the isolated auth database and downgrade only that test user's role before its next request. The guard rereads the role. Avoid changing a real user's permissions. For the signed-out check clear the application cookie while retaining any required platform-level protection access.
8. Record date/time, project, deployment and SHA, database identity, request method, app role, actual HTTP status, safe JSON error or count, and cache headers. Compare the returned ID set with migration 028. As reader, also run the aggregate check below. Close only after all five hosted results and source-state checks are evidenced. Omit cookies, passwords, DSNs, query strings containing credentials, and customer data from the report.

```sql
SELECT count(*) AS sources,
       count(*) FILTER (WHERE enabled IS FALSE
         AND configuration_status = 'unconfigured'
         AND connection_status = 'pending_verification'
         AND last_verified_at IS NULL
         AND last_attempted_collection IS NULL
         AND last_successful_collection IS NULL) AS untouched_sources
FROM marketing_hub.data_sources;
```

Expected result on a fresh 028 target is 14 in both columns. This query has not been run on a hosted target in this review.

## Existing TypeScript diagnostics

A fresh `npm run typecheck` against the reviewed source reproduced the same diagnostics as the recorded main baseline. The three affected files have no diff between `10ff545` and `ea8be7a`.

| Location | Diagnostic |
| --- | --- |
| `src/app/api/inquiries/route.test.ts:148:7` | TS2345. A plain Request fixture is passed to a handler expecting NextRequest. |
| `src/lib/inquiries/environment.test.ts:41:17` | TS2540. The test assigns to the read-only NODE_ENV property. |
| `src/lib/inquiries/journeyRequestEnrichment.test.ts:9:7` | TS2739. A Journey fixture lacks createdAt and updatedAt. |

These are standalone typecheck findings. All 17 registry and route tests passed again during closure review. The previously reviewed full unit suite passed 785 tests. The design branch contains documentation only.
