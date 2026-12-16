# GA4 review and release decisions

The unit of approval for GA collection is the public page and its current content. Production is off. The normal preview build uses the mock adapter or leaves analytics disabled. The separate packet test runs on loopback with a synthetic measurement ID.

## Which referrals survive

`initialReferrer` accepts exact HTTP(S) hosts and emits a canonical HTTPS origin. It drops credentials, non-default ports, unapproved subdomains, paths, queries and fragments. Unknown hosts and browser/app handoffs with an empty referrer produce an empty value. A published platform host establishes a possible source. It does not establish a visit, a campaign, a customer relationship or the visitor's business unit.

| Source | Approved examples and normalization | Basis |
| --- | --- | --- |
| AI assistants | ChatGPT including legacy `chat.openai.com`, Perplexity, Claude, Gemini including legacy Bard, and Microsoft Copilot. Gemini retains its own origin. Shared Bing search traffic stays Bing. | [Matomo AI detection definitions](https://github.com/matomo-org/searchengine-and-social-list/blob/master/AIAssistants.yml) |
| Search | Google supported country domains, with or without www, retain their country hostname. Yahoo Search and its redirector, Yahoo Japan search, Naver Search, Yandex .ru/.com, DuckDuckGo, Bing and Baidu have explicit entries. | [Google domain list](https://www.google.com/supported_domains) · [Google ccTLD transition](https://blog.google/products-and-platforms/products/search/country-code-top-level-domains/) · [Matomo search definitions](https://github.com/matomo-org/searchengine-and-social-list/blob/master/SearchEngines.yml) |
| Social and travel | Reddit, YouTube, Pinterest, X including t.co, Threads including l.threads.net and l.threads.com, Instagram, Facebook, TikTok, LinkedIn and Tripadvisor's public .com site. | [Social detection definitions](https://github.com/matomo-org/searchengine-and-social-list/blob/master/Socials.yml) · [Tripadvisor business links](https://www.tripadvisor.com/business/insights/how-to-add-contact-details-to-your-tripadvisor-listing) |
| Approved partner | The owner identified Sungrow's public summit article and KoraScale's reception work. Only `www.sungrowpower.com` is approved. Capture its origin when actually supplied. Add future partners by PR with the owner, dated public example, exact hostname and a negative sibling-host test. | [Sungrow GEPS 2026](https://www.sungrowpower.com/en/pioneer-as-one-success-for-all-sungrow-connects-all-scenario-innovation-with-partner-growth-at-geps-2026-eu) |

Apps, privacy controls, intermediate redirects, link shorteners and referrer policies can remove or replace the source. Google country domains increasingly redirect to google.com. An untagged direct/unknown session cannot be reassigned to an AI assistant or partner. ChatGPT's published `utm_source=chatgpt.com` pattern is supported even when referral information is absent. [Observed source parameter](https://github.com/matomo-org/searchengine-and-social-list/issues/115)

## Campaign registration

Use lowercase ASCII campaign values. Keep the link ledger with the marketing owner. Record owner, approval date, destination, exact five fields, active dates and retirement date. Values describe the promotion and contain no recipient, customer, CRM, search-query or health-interest identifiers.

| Key | Naming rule | Example |
| --- | --- | --- |
| `utm_source` | Public channel or approved partner label | `sungrow`, `newsletter` |
| `utm_medium` | Agreed channel vocabulary | `referral`, `email`, `cpc`, `paid_social` |
| `utm_campaign` | Year and quarter, market, initiative | `2026q4-eu-summit` |
| `utm_content` | Placement and variant | `event-page-a` |
| `utm_term` | Optional approved audience-independent keyword bucket | `corporate-travel` |

Example link for owner review: `/solutions/corporate-travel?utm_source=sungrow&utm_medium=referral&utm_campaign=2026q4-eu-summit&utm_content=event-page-a`. Register the custom tokens in the environment's comma-separated `NEXT_PUBLIC_GA_UTM_VALUES`, rebuild a mock preview, and check the emitted `page_location`. Unknown values and duplicate keys drop out. The implementation validates a shared token vocabulary across fields. The ledger records permitted combinations. Publish the campaign link after the website build containing the approved tokens is released. Remove retired values in the next approved build after the reporting window.

Consent on the original landing page preserves approved parameters still in its URL. If a visitor navigates first, the new URL can lose them. An allowed document referrer may still supply a source, with less detail. No pre-consent landing buffer, session storage, cookie or backfill is introduced. This produces a measurable coverage gap, particularly for campaigns whose visitors explore before opting in. Report consented sessions as the denominator. A future Campaign Registry could version approvals, validate per-field combinations and export a reviewed build artifact, with expiry and audit history. This PR adds no registry service or MDH dependency.

## Editorial review of sensitive content

Journey bodies, itinerary days, article text, content blocks and CTAs are editable. A benign title, canonical category or slug cannot establish that viewing the page is safe to report. Both detail routes default to excluded. On an authorized content environment run `npx tsx scripts/analytics/content-review.ts journey <slug>` or use `inspiration`. The read-only command returns the resolved published record and its SHA-256 review key. The editorial/privacy owner reviews that record, the rendered page, links and attachments for health or other sensitive inferences, then records their decision and date. Add only approved keys to the **server-only** comma-separated `GA_REVIEWED_CONTENT`. Review linked material separately if it can change independently. Withdraw the key if the page or linked material becomes sensitive.

The fingerprint covers the normalized published record including its ID, nested body and dates. Any change to the record invalidates approval, even a harmless correction. An empty list suppresses all Journey and Inspiration detail analytics. Only the eligibility decision goes to the client along with the existing catalog parameters. Static medical, private and unknown routes remain excluded. A review key is unnecessary for publication. A consented transition to an excluded page stops the tag, clears page context and drops outstanding receipt callbacks. Returning to an eligible page starts a new measured view.

The empty same-origin frame gives automatic form, link and navigation listeners a separate document. Code in that frame can still access its same-origin parent and cookies. Continue to treat the Google library as trusted third-party code and recheck wire payloads after tag, stream, consent or site changes. The frame alone provides no guarantee against library changes or additional Google destinations.

## Fixtures and browser checks

Only an isolated synthetic environment is suitable for these commands. Use the normal public schema and `scripts/analytics/fixtures.sql` to insert two active Journeys and two active articles in a fresh QA database. Only the museum walk and city guide are eligible. The neutral-slug quiet walk and city notes have synthetic medical text and receive no approval. Inspect and register the two eligible review keys. Supply `2026q4-cn-museums` in the preview UTM values. Set `VERCEL_ENV=preview`, leave the test notification inbox empty and use `NEXT_PUBLIC_GA_MODE=mock`. Provide both the build and server the fixture database and review configuration.

Run `node scripts/analytics/verify-catalog.mjs http://127.0.0.1:4143`. One synthetic contact inquiry is saved. A second confirmation reuses the first receipt in Chromium. The test checks exactly one conversion, two starts, canonical redirect, detail pairs, back/forward, CTA location, denial, cross-tab withdrawal and exclusion on both neutral-slug medical fixtures. For a hosted run, verify the immutable deployment SHA, preview environment, synthetic-only database, disabled notification routing and protection first. Supply its exact origin in `QA_ISOLATED_PREVIEW_ORIGIN` and as the script argument. Archive the deployment ID, commit and aggregate results. Never seed a shared preview DB or clone production customer data for this test.

For an offline packet inspection, build a separate **loopback-only** copy with `NEXT_PUBLIC_GA_MODE=live`, `NEXT_PUBLIC_VERCEL_ENV=production` and synthetic ID `G-KSQATEST01`. Keep server-side inquiry routing in preview. Download only the vendor JavaScript for that synthetic ID from Google's `/gtag/js` endpoint into a temporary file. Run `node scripts/analytics/verify-payloads.mjs http://127.0.0.1:4144 /path/to/tag.js`. Chromium models the canonical origin, blocks external DNS, loads the app from loopback, serves the downloaded library from memory, and intercepts request URLs, headers, POST bodies and batched events before delivery. Record only the script hash, event names, cookie names and results. The script contains no real recipient address or Google credential.

## Verification evidence, 16 December 2026

| Check | Observed result |
| --- | --- |
| Automated tests | 817 tests passed across 84 files. ESLint passed for the analytics modules, components and scripts. The local Next.js fixture builds completed. |
| Published fixture navigation | Chromium visited two approved and two excluded synthetic records backed by an isolated PostgreSQL database. Each eligible detail visit emitted one page view and one matching detail event. Canonical redirects, back/forward, both detail CTAs, exact Sungrow attribution, UTM filtering, medical exclusion and two-tab withdrawal passed. One saved synthetic inquiry and a replay of its receipt emitted one lead. |
| Failure and retry | The original mock browser suite also passed. It exercised invalid input, an unsuccessful server response, a successful retry, both contact links and withdrawal. |
| Google tag request capture | The downloaded tag (SHA-256 `cb725dc8ce5e62be8fa51334788debf8e6a6ffd4ccdcca1835d58a292faef3b5`) generated, in order, `page_view`, `inquiry_start`, `generate_lead`, `page_view`. Chromium inspected the request headers, URLs and bodies before delivery. The test found no seeded personal values, sensitive routes, raw referral query, internal frame path, duplicate event or unexpected tag destination. It observed `ksga_ga` and `ksga_ga_KSQATEST01` after consent and verified their removal after withdrawal. Zero events reached Google. |
| Hosted and property evidence | The two Vercel preview builds at the independently reviewed commit succeeded. The PR records deployment status for subsequent commits. A hosted run against a confirmed isolated synthetic database, GA Realtime/DebugView receipt and processed acquisition reporting still require the designated environments and owner approvals. |

### Existing TypeScript diagnostics

`npm run typecheck` reports the same three pre-existing errors. The analytics changes added none.

| File and line | Code | Diagnostic |
| --- | --- | --- |
| `src/app/api/inquiries/route.test.ts:148` | TS2345 | A test passes a `Request` where the route requires a `NextRequest`. |
| `src/lib/inquiries/environment.test.ts:41` | TS2540 | The test assigns to the read-only `NODE_ENV` property. |
| `src/lib/inquiries/journeyRequestEnrichment.test.ts:9` | TS2739 | The Journey fixture lacks `createdAt` and `updatedAt`. |

## Google owner setup and receipt verification

A GA4 property contains data streams. The **measurement ID** (`G-…`) identifies the web tag destination. The **numeric property ID** identifies the property used for reporting. The **stream ID** is a separate numeric field. For an isolated test, select the test property before copying either requested identifier. [Measurement ID](https://support.google.com/analytics/answer/12270356) · [Property ID location](https://developers.google.com/analytics/devguides/reporting/data/v1/notebooks/report-tasks#step_2_configure_your_ga_property_id) · [Stream ID](https://support.google.com/analytics/answer/12332343)

| Owner setting | Action and evidence to retain |
| --- | --- |
| Property identity | Record the **numeric property ID** from Admin → Property details, its reporting timezone, stream ID and measurement ID. Confirm the operational reporting timezone with Marketing and MDH before comparing dates. Use the same timezone in test and production. |
| Enhanced Measurement | Disable it on this stream. Confirm browser history, form interactions, outbound links, scroll, video, downloads and search are off. Check for duplicate destinations and GTM installs. [Settings](https://support.google.com/analytics/answer/9216061) |
| Advertising | Keep Google Signals, ads personalization, Ads links and remarketing off unless separately reviewed. Review account data sharing. [Google Signals](https://support.google.com/analytics/answer/9445345) |
| User-provided data and redaction | Disable automatic user-provided data collection. Enable email redaction and list sensitive query keys under web stream data redaction as defense in depth. Inspect browser requests before relying on processing-time controls. [Data redaction](https://support.google.com/analytics/answer/13544947) |
| Conversion | Mark exact `generate_lead` as a Key Event, counted **once per event**. Record the effective date. [Key Events](https://support.google.com/analytics/answer/13128484) |
| Dimensions | Use Event scope for `business_unit`, `page_type`, `inquiry_type`, `cta_location`, `site_language` and `destination` as needed. Use predefined content ID/type. Register `content_slug` only after reviewing cardinality. [Custom definitions](https://support.google.com/analytics/answer/14239696) |
| Retention | Start the test property at two months and disable reset on new activity. The privacy owner must approve the production duration and document it separately from cookie lifetime. Standard aggregate reports have different retention behavior. [Retention controls](https://support.google.com/analytics/answer/7667196) |

**Real test collection requires separate owner approval.** Use a dedicated test property and web stream with synthetic data, a known editor and no advertising links. Obtain the test property ID, test measurement ID, exact preview origin and authorized window. The current PR includes no preview-to-Google mode. For a later implementation, require Vercel Preview, a dedicated opt-in flag, an exact immutable fixture hostname and a code-reviewed test measurement ID. Reject the official ID, www production host, missing inputs and all other combinations. Set test cookie scope to the fixture host. Automatically expire the QA flag at the end of the approved window. Keep the production gate independent. Test negative combinations before permitting any network delivery.

After owner authorization, start with a clean browser. Check Network and Application storage before consent, then grant and inspect cookies and decoded `g/collect` requests for the test ID. Use synthetic canaries in the query, referrer and form. Verify one view/detail pair, one saved lead, no receipt replay conversion and no unexpected forms/outbound/history events. Visit sensitive pages, withdraw in a second tab, and repeat. Verify frames and cookies disappear and collection stops. In test-property Realtime or DebugView match each expected event and parameter. Use debug mode for DebugView, then a separate non-debug synthetic visit for standard reports if a developer-traffic filter is active. After processing, confirm session source, medium and campaign under Traffic acquisition, the Key Event count and reporting date. Record results and teardown, remove the test gate and expire the preview. A blocked-network capture cannot establish Google receipt or processed attribution.

## Production decision and rollback

- [ ] Privacy owner approves the operator/recipient disclosures, contact and rights process, purposes, data categories, cookies, retention, transfer locations and safeguards. Assess any separate cross-border consent required for the applicable visitor populations. Jurisdictional assessment and final notice remain open. [PIPL Article 39](https://en.spp.gov.cn/2021-12/29/c_948419_2.htm) · [EDPB consent guidance](https://www.edpb.europa.eu/system/files/2026-04/edpb-summary-consent_en.pdf)
- [ ] Marketing owner signs off the unit mapping, registered campaign links, reviewed content keys, property settings and provision of the numeric property ID.
- [ ] Attach the authorized hosted fixture run and isolated Google receipt/acquisition evidence. Resolve discrepancies and reconfirm the target stream, www host and public build variables.
- [ ] Obtain explicit production release and collection approval. Record approver, effective time, release SHA and rollback build before enabling the official ID and live mode.
- [ ] On duplicate or unexpected collection, suspend the approved release by restoring the known analytics-disabled build or clearing live mode and rebuilding. Verify the canonical site loads no tag on a fresh consented session. Public build flags take effect on document reload. Existing open tabs can retain the older bundle. For a suspected disclosure, involve the privacy owner immediately, record the affected time range and review property-side handling/deletion. Preserve only redacted evidence.
