# KoraScale public website GA4

Production collection requires separate approval. The official web stream supplied for this task is **KoraScale Official Web**, stream ID `16553200791`, measurement ID `G-0X9F5QG7Q5`. The property owner must still verify the settings below in GA Admin.

See the [independent review follow-up](./mkt-ga4-review.md) for content approvals, verified referrals, campaign registration, fixture and wire tests, owner settings and the release decision.

## Audit and coverage

The feature starts from `main` at `10ff545`. On December 15, 2026 the HTTPS apex returned 307 to the www homepage, which returned 200. The root layout and public canonical URLs also use www. The repository and served homepage HTML contained no Google tag, GTM container or analytics consent manager. The existing privacy page described inquiry processing and marketing consent. It had no analytics preference or withdrawal control.

Next App Router serves Journey and Inspiration detail from resolved public records. Corporate Travel has two public service pages and inquiry buttons. The shared inquiry form handles contact, custom journey, specific journey and corporate requests. Its POST API waits for persistence before reporting success, with a separate anti-spam decoy response. No dedicated case-study route was found. This change adds a consent control, a public-page allowlist, a client event utility and an internal empty HTML response for the tag. Private applications, Guest Portal links, auth, booking, admin, checkout and unknown paths are outside collection. The medical-travel route is excluded because a visit or contact click could disclose health interests.

## Event dictionary

Every emitted event carries page context. Detail events fire alongside the page view on entry, including a return visit through browser history.

| Event | Trigger and classification |
| --- | --- |
| `page_view` | First consented render and each different eligible pathname. Repeated effects, query edits, fragments, validation and modal open/close keep the current view. A reload is a new document view. |
| `view_journey` | Reviewed active Journey resolved by the public page and matched to its canonical catalog slug. |
| `view_inspiration` | Reviewed published article resolved in its canonical category. |
| `view_business_service` | Entry to `/solutions/corporate-travel` or `/solutions/corporate-travel-experiences`. |
| `view_case_study` | Reserved. Attach to a published case-study entity when a detail route exists. |
| `click_plan_trip` | Leisure planning button, journey departure request or internal link to the planning form. |
| `click_request_proposal` | Corporate inquiry CTA in the hero, bottom section or a corporate article CTA that opens the corporate form. |
| `inquiry_start` | First consented edit in the shared form per form instance/reset. Opening, focusing, prefilling and the hidden spam field do not qualify. |
| `generate_lead` | Confirmed receipt from the shared inquiry API, once per submission reference in the document. Includes saved inquiries with failed or skipped notifications. |
| `contact_whatsapp` | Click on the site's configured WhatsApp contact link. Article share actions are excluded. |
| `contact_email` | Click on a mailto link on a measured page. Only the event and placement are collected. |

The conversion callback captures the active consented page before POST. It requires a 201 success body, a valid server reference, a recognized notification status and the same honeypot predicate used by the API. Validation, HTTP errors, malformed replies, the decoy 201, duplicate handling and withdrawal during submission cannot produce a conversion. A visitor who closes or leaves the page before confirmation can therefore be absent from GA. The inquiry database remains the source of operational totals.

## Parameters and attribution

| Parameter | Source and accepted values |
| --- | --- |
| `business_unit` | `business` for explicit corporate service or inquiry, `leisure` for custom journey planning or published Explore Together, Deep Discovery and Signature Journeys products, otherwise `unknown`. A specific journey request inherits its resolved page classification. General contact and editorial subject matter alone carry no unit. |
| `content_type` | `journey`, `inspiration`, `business_service`. |
| `content_id`, `content_slug` | Published catalog ID and canonical slug where available. Service slugs are fixed. Customer and submission IDs are excluded. |
| `destination` | Published place or region slug, or a Journey's enumerated catalog region. Form destination preferences are excluded. |
| `inquiry_type` | Existing form intent, currently `custom_journey`, `journey_request`, `corporate_visit` or `general_contact`. |
| `cta_location` | `hero`, `page_end`, `article`, `planning`, `journey_detail`, `corporate_hero`, `corporate_bottom`, `navigation`, `footer`, `content`. |
| `page_type`, `site_language` | Static page key or validated detail/list kind, and `en` from the site's published language. |
| `page_location`, `page_referrer`, `page_title` | Canonical public URL with approved UTMs only, previous measured path or approved external referral domain, and a fixed page-type label. |

The browser URL stays intact. GA receives the standard `utm_source`, `utm_medium`, `utm_campaign`, `utm_id`, `utm_term`, `utm_content`, `utm_source_platform`, `utm_creative_format` and `utm_marketing_tactic` keys for approved public values. Common channels such as `google`, `cpc`, `newsletter` and `email` are built in. Supply published campaign IDs, names and creative tokens through `NEXT_PUBLIC_GA_UTM_VALUES` before distributing those links. Values are case sensitive and limited to 100 ASCII letters, digits, underscores, dots or hyphens. Duplicate keys and unapproved values are dropped. For example, approve `winter-china` to attribute `?utm_source=newsletter&utm_medium=email&utm_campaign=winter-china`. Never register a per-recipient token. Consent granted after the visitor leaves the landing page can lose the landing campaign.

## Consent and privacy assessment

The original site's lack of an analytics choice blocks activation. The proposed control offers equally styled allow/decline actions and a settings button at the foot of eligible pages. The browser stores a versioned choice for 180 days, synchronizes tabs and fails closed when storage is unavailable. Before grant the app loads no tag or analytics frame. Withdrawal disables the active tag, discards its queue, removes its frame and expires its namespaced site cookies. Google can receive consented events that have already left the browser.

The tag runs in a separate same-origin document with no forms, outbound links or referrer. It receives only constructed parameters. The implementation suppresses default config pageviews and disables advertising storage, ad personalization and Google signals. Enhanced measurement and property-level features still require owner review. Screen size, device data, a pseudonymous browser identifier and network metadata can accompany consented Google requests. Ad blockers, blocked cookies, interrupted navigations and declined consent affect coverage.

Before activation, the privacy owner should confirm the operator and Google recipient disclosures, processing locations, retention, applicable transfer safeguards and a working rights contact for the audiences served. For EU visitors, review consent and withdrawal. Where PRC cross-border rules apply, assess overseas recipient disclosures and separate consent. Record the approved notice and release date. [EDPB consent guidance](https://www.edpb.europa.eu/system/files/2026-04/edpb-summary-consent_en.pdf) · [PIPL cross-border provisions](https://en.spp.gov.cn/2021-12/29/c_948419_2.htm)

## Configuration and release

1. Leave `NEXT_PUBLIC_GA_MODE` blank for a disabled build. For local or Vercel Preview testing, set it to `mock` and leave the measurement ID blank. Mock mode emits `korascale:ga-mock` browser events. It creates no Google connection. Public environment variables are bundled at build time.
2. In GA Admin → Data streams → KoraScale Official Web, review **Enhanced measurement**, reported enabled in the brief. Turn it off for this implementation. Specifically verify that browser-history page views, form interactions, outbound clicks, search, downloads, scroll and video tracking are off. Disable automatic user-provided data collection and check the Google tag for extra destinations, linked ads, site search, cross-domain linker and duplicate CMS/GTM installs. Enable email redaction as a secondary safeguard. [Manual pageviews](https://developers.google.com/analytics/devguides/collection/ga4/views) · [Enhanced measurement settings](https://support.google.com/analytics/answer/9216061) · [Data redaction](https://support.google.com/analytics/answer/13544947)
3. In Admin → Data display → Events, create or mark the exact event name `generate_lead` as a **Key Event**, counted **once per event**. Keep inquiry starts and contact clicks as funnel steps. Record the effective date for reporting. [Key Event setup](https://support.google.com/analytics/answer/13128484) · [Counting method](https://support.google.com/analytics/answer/13366706)
4. In Admin → Data display → Custom definitions, create **Event** scope dimensions using the exact parameter keys `business_unit`, `page_type`, `inquiry_type`, `cta_location`, `site_language` and `destination` as needed. Use predefined Content ID and Content type. Register `content_slug` only if editorial reporting requires its cardinality. Use built-in traffic acquisition dimensions for UTMs. [Event-scoped dimensions](https://support.google.com/analytics/answer/14239696) · [Reporting schema](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema)
5. After privacy and production approval, an owner can configure Production-only `NEXT_PUBLIC_GA_MODE=live`, the official `NEXT_PUBLIC_GA_MEASUREMENT_ID`, and approved UTM tokens. Verify Vercel exposes its system variable `NEXT_PUBLIC_VERCEL_ENV=production`. The tag also requires a production Node build and the exact HTTPS www origin. Rebuild after a configuration change. To suspend collection for newly loaded pages, clear the mode and rebuild through the approved release process.

## Preview verification

Run the following in the feature checkout. The browser check uses the real UI and intercepts the inquiry endpoint, simulating a failed save followed by a saved receipt. It blocks external requests. The database-backed API and validation logic have separate repository unit tests.

```sh
npm test
NEXT_PUBLIC_GA_MODE=mock NEXT_PUBLIC_GA_UTM_VALUES=winter-china npm run build
npm run start -- --hostname 127.0.0.1 --port 4139
# In a second terminal with Playwright Chromium installed
node scripts/analytics/verify-preview.mjs http://127.0.0.1:4139
```

For a hosted mock preview, subscribe in DevTools before granting consent or following a Next link:

```js
window.addEventListener('korascale:ga-mock', ({ detail }) => console.log(detail))
```

Use synthetic examples only. Check first visit, decline, grant, refresh, cross-tab withdrawal, back/forward, query-only changes and fragment links. Visit a published Journey and Inspiration in a preview with a test content database. Confirm one page view and one matching detail event. Open each inquiry CTA, edit two fields and expect one start. Validate that contact events contain no URL or address. Add a synthetic email and passport canary to an unapproved URL parameter and inspect every event including its referrer. Verify the Network panel contains no Google tag or collection request in mock mode. A blank-mode preview should show neither a consent banner nor events.

The mock verifies application behavior. Google receipt, property-side event duplication, cookies written by the actual tag and acquisition reports require review in an isolated test property or an explicitly approved live verification. Keep the official stream out of preview builds. Check Realtime or DebugView for exactly one view and one conversion, the GA request payload and the absence of new collection after withdrawal, then verify session source/medium/campaign once processed.

## Future Marketing Data Hub integration

A separate read-only job could fetch aggregate daily observations through the GA4 Data API. Obtain the numeric **property ID** from Property details, enable the Data API in a Google Cloud project and grant a dedicated server-side identity Viewer access to that property using the analytics.readonly scope. Keep credentials in server secrets.

Use `properties.runReport` filtered to stream `16553200791` and the event dictionary. Start with `date`, `eventName` and `customEvent:business_unit` against `eventCount` and `keyEvents`. Verify dimension compatibility and preserve property timezone. Record the query version, property/stream, retrieval time, quotas and any thresholding or other-row metadata. Upsert by property, stream, date, event, dimension tuple and contract version. Re-fetch recent days for late data, paginate and back off on quota errors. Reconcile aggregate saved inquiries separately with documented consent, client delivery and Key Event effective-date differences. [Data API reports](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport) · [Custom dimensions](https://developers.google.com/analytics/devguides/reporting/data/v1/advanced) · [Quotas](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas)

Map GA `leisure` to MDH `korascale_leisure`, `business` to `korascale_business`, and `unknown` or missing values to unknown scope (null in the MDH-01 classification). Preserve GA's missing-value provenance. An all-unit total needs its own explicitly aggregated query. This plan requires no MDH schema change, credentials or scheduled job in this PR.
