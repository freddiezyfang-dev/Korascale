# MDH-01 · Hosted preview verification

**Hosted verification passed on 2026-12-15.** All five required HTTP cases and the 14 source-state checks passed. The selected Vercel project is `my-travel-web`. All database and runtime changes in this verification are scoped to disposable preview infrastructure. The application code under test is PR #36 at `ea8be7a2ca82531d9077623cb3096357970bc044`.

## Target and configuration

| Item | Verified evidence |
| --- | --- |
| GitHub | PR #36 open, head `feat/mdh-01-data-source-registry`, base `main`. Both Vercel checks reported success at closure. [PR](https://github.com/freddiezyfang-dev/Korascale/pull/36) |
| Original deployment | Vercel confirmed the reviewed SHA, branch and READY state for `dpl_21w6bqNe6WkTbQHrfoR124fVeuBb`. [Deployment](https://vercel.com/freddiezyfang-devs-projects/my-travel-web/21w6bqNe6WkTbQHrfoR124fVeuBb) |
| Configured deployment | READY at the same reviewed SHA and feature branch. This is the deployment used for the final 200, 401, 403 and 405 checks. [Configured preview record](https://vercel.com/freddiezyfang-devs-projects/my-travel-web/EKCroJKLJ5vzxFZLXuPVzt1dgwxs) |
| Approved Neon target | Free organization `korascale`, new isolated project `korascale-mdh01-pr36-preview` (`muddy-field-65418894`), fresh default branch `pr36-preview` (`br-morning-meadow-amumqphg`), database `marketing_preview`. Owner explicitly approved this target. Preflight confirmed `mdh_preview_owner`, zero application tables and absent `marketing_hub` schema. |
| Migration and initial rows | Executed the eight statements of reviewed migration 028 within a single transaction on that database. The actual reader returned exactly the 14 seed IDs. All 14 had enabled false, configuration unconfigured, connection pending verification, and null verification, attempted-collection and successful-collection timestamps. |
| Reader | `mdh_registry_reader` can connect, use the registry schema and select the registry table. Verified no registry mutation/control privileges, no schema creation, no temporary-table creation, no Neon superuser membership, no future-object grants and no CONNECT on the auth database. |
| Test login | With separate owner approval, created `website_auth_pr36` in the disposable Neon project. Used the website's existing user, session and rate-limit structures and a disposable account. Branch-only Preview secrets supply a restricted auth runtime connection and rate-limit pepper. Its runtime role has no CONNECT to the marketing database and cannot update website users. |
| Environment scope | The original Vercel environment inventory showed no marketing binding. After the missing-binding test, verified that the sensitive variable `MARKETING_REGISTRY_DATABASE_URL` targets only Preview and the exact feature branch on `my-travel-web`. Only the reader DSN was supplied. A temporary deployment-protection access link was used for HTTP testing. No access link, login credential, cookie or DSN is included here. |

## Runtime checks

| Case | Expected | Actual |
| --- | --- | --- |
| Signed-out GET | 401 | **Pass.** The hosted application returned `{"ok":false,"error":"UNAUTHENTICATED"}`, JSON and `Cache-Control: private, no-store`. The Vercel account could reach the deployment without an application session. |
| Empty POST | 405 | **Pass.** A protection-authorized client with no application session reached the immutable reviewed preview and received HTTP 405. |
| Admin GET with missing marketing configuration | 503 | **Pass.** Login and session introspection returned 200 and confirmed an admin. Registry GET then returned 503 with `REGISTRY_UNAVAILABLE` on the unbound deployment. [Unbound deployment](https://vercel.com/freddiezyfang-devs-projects/my-travel-web/9ynCUKvz2w46jF1QGXKTkstJ2Pbu) |
| Admin GET with registry reader | 200, 14 seeds with initial states | **Pass.** A real preview login and session introspection confirmed admin. The hosted endpoint returned 200 and exactly the 14 seed IDs. Every row had the initial flags and null collection and verification timestamps. |
| Non-admin GET | 403 | **Pass.** Changed only the disposable test user to ordinary user in the isolated auth database. With the same valid session, introspection returned 200 with isAdmin false and registry GET returned 403 with FORBIDDEN. |

Direct CLI connections initially timed out. A hosted Vercel fetch and the Mac's configured HTTPS proxy with normal Vercel deployment access reached the application. Database and hosted JSON checks independently verified the same 14 source definitions. The configured deployment also repeated the signed-out GET and empty POST checks successfully.

## Handoff

The marketing reader, branch-scoped Preview bindings and approved disposable databases remain available for review. At the end of testing the disposable account had ordinary-user permissions, a cleared password hash and zero live sessions. The local password and cookie files were removed. A future authenticated replay needs its own disposable login. The protection-access links were kept private.

To repeat the controls, use the immutable deployment records above. Use the unbound deployment for the missing-configuration case and the configured deployment for the other four cases. Verify the application session role before each authenticated assertion. PR #36 remains open. No production deployment, migration or configuration change was performed.

## Existing TypeScript diagnostics

A fresh `npm run typecheck` against the reviewed source reproduced the same diagnostics as the recorded main baseline. The three affected files have no diff between `10ff545` and `ea8be7a`.

| Location | Diagnostic |
| --- | --- |
| `src/app/api/inquiries/route.test.ts:148:7` | TS2345. A plain Request fixture is passed to a handler expecting NextRequest. |
| `src/lib/inquiries/environment.test.ts:41:17` | TS2540. The test assigns to the read-only NODE_ENV property. |
| `src/lib/inquiries/journeyRequestEnrichment.test.ts:9:7` | TS2739. A Journey fixture lacks createdAt and updatedAt. |

These are standalone typecheck findings. All 17 registry and route tests passed again during closure review. The previously reviewed full unit suite passed 785 tests. The design branch contains documentation only.
