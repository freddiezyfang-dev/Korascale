# MDH-02 · Metric dictionary V1 and observation contracts

**Review scope.** Six families cover external intelligence, owned website performance, aggregate commercial outcomes and qualitative evidence. The dictionary contains definitions only. Each family below inherits the complete observation envelope and revision rules in the [schema proposal](MDH-02-schema.md).

## Metric dictionary V1

| Identifier | Definition and basis | Unit, domain and aggregation |
| --- | --- | --- |
| `market.international_tourist_arrivals` | Arrivals in one named publisher series whose methodology identifies international overnight tourists. Capture the series definition and any source estimate flag. Border crossings, unique people and same-day visitors require separate definitions. | Arrivals, nonnegative integer for reported unit counts. Preserve published scaling and rounding. Sum only proven disjoint periods or populations with identical definitions and coverage. |
| `trends.relative_interest` | Google Trends Explore interest-over-time index for one term or topic within its export's normalization context. Sample-based and normalized. | Index points on the provider's 0–100 scale. No summation, cross-export averaging or conversion to searches. Preserve low-volume reporting and any bound such as “less than one”. |
| `keyword.monthly_search_volume` | Publisher estimate of searches in a named month for a keyword group and its close variants under specified targeting and network. | Estimated searches/month, nonnegative. Retain interval bounds when supplied. Do not substitute a range midpoint, rolling average or overlapping keyword sum. |
| `gsc.clicks` | Clicks reported by Search Console for the selected property's search result scope. Provider-measured count. | Clicks, integer ≥ 0. Sum disjoint finalized days for the same property/report scope. |
| `gsc.impressions` | Impressions counted under Search Console's aggregation rule for the selected property/report. | Impressions, integer ≥ 0. Same rollup rule as clicks. Preserve the distinction between property and page aggregation. |
| `gsc.ctr` | Reported click-through rate for the exact scope. A derived measure with clicks as numerator and impressions as denominator. | Decimal fraction in [0,1]. For rollups use total clicks divided by total impressions. A zero denominator yields an undefined rate; store any provider display convention in provenance. |
| `gsc.average_position` | Provider average topmost result position under the report's aggregation rule. | Position, decimal ≥ 1 when defined. Prefer the matching provider aggregate. A computed rollup requires disjoint scopes, matching semantics and impression weights; mark rounding and derivation. |
| `inquiry.accepted_count` | Count of distinct accepted, non-test, non-spam inquiries first received in the period under an owner-approved deduplication and eligibility contract. Count inquiries independently of how many orders later result. | Inquiries, integer ≥ 0. Sum only mutually exclusive groups with full coverage, compatible eligibility versions and authorized disclosure. |
| `research.documented_finding` | One attributable, reviewable proposition in an approved edition of a report or public source. Evidence may be descriptive, methodological or interpretive. | Text with precise locator, no numeric unit or currency. A citation, quotation, translation or corroboration is not an additional unit of demand. |

The nine original definitions above use no currency. The amended dictionary below adds monetary contracts with currency, nominal/real basis, gross/net basis, valuation period and conversion provenance. The official source documentation supports the platform definitions. [Google Trends data](https://support.google.com/trends/answer/4365533?hl=en) · [Keyword Planner historical metrics](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-historical-metrics) · [Search Console performance measures](https://support.google.com/webmasters/answer/7576553?hl=en)

## Required envelope for every family

| Contract field | Acceptance rule |
| --- | --- |
| Source, dataset, original reference | Require the 028 source ID, allowlisted dataset/property key, source-native identifier or URL plus row/page/response locator, and an authorized import receipt. A homepage alone is insufficient. |
| Value and period | Carry metric/version, typed value or explicit absence reason, unit/currency, measurement basis, source period boundaries and timezone or unknown basis. Preserve reported precision and interval endpoints. |
| Collection and issuance | Record actual collection timestamp and ingest timestamp independently. Preserve publication time/date, release/vintage and finality when available. A report issued today may describe a prior year. |
| Dimensions | Declare geography and its role, language and its role, segment, product, channel and business unit. Each has a scoped member, total, unknown or inapplicable state. Known classifications carry a basis and evidence reference. Distinguish publication language from audience language. |
| Completeness and quality | State whether the input covers the declared grain, any suppression/truncation/preliminary status, and whether a reviewer can use the figure. An absent bucket stays absent unless an explicit missingness record is justified. |
| Identity and history | Use the family grain plus the shared stable identity. Attach the import and source locator to each accepted revision. A repeated identical value in an equivalent report is corroboration. A verified correction is a new revision with lineage. |

### 1. Market statistics

**Grain and provenance.** One source series × destination/reporting territory × origin population when defined × reference period × methodology × metric. Begin with `un_tourism` only after identifying a licensed dataset and its actual arrivals series. A `china_nia` bulletin is a different source; map a series only where its published population and unit match. Capture publisher, edition, series code, table/row and footnotes, publication date and collection time.

**Scope and revision.** Preserve calendar or fiscal month, quarter or year and the publisher's timezone convention. Origin and destination are separate axes. Segment, product, channel, language and business unit remain unknown/inapplicable unless supplied. Flag provisional or estimated releases and partial territorial coverage. Never add a regional total to its components. A revised release for the same series and period supersedes the previous number; a changed population or methodology starts another series.

### 2. Search trends

**Grain and provenance.** `google_trends`, approved Explore interest-over-time dataset, exact keyword or topic ID × normalization context × emitted time bucket. Context includes the entire comparison set and its geo assignments, category, search surface, geography, request start/end, resolution and source timezone basis. Reference the reproducible Explore selection, export digest, source column and bucket. Collection time is export/acquisition time when evidenced; record later receipt separately.

**Scope and revision.** The term's script and export UI language provide no audience-language measurement. Preserve explicit geography/filter scope; segment, product and unit require independent evidence. Search surface is a series qualifier and may support an explicitly documented channel mapping. Preserve partial endpoints, reported zero and low-volume or censored markers. New exports with different windows are independent scales. Repeated sampling with identical context can vary; record the vintage and retain a qualified later revision only under an agreed sampling policy. [Google Trends methodology](https://support.google.com/trends/answer/4365533?hl=en)

### 3. Keyword demand

**Grain and provenance.** `google_keyword_planner`, approved planning dataset/account alias, canonical upstream keyword/variant group × target geographies × language targets × network × calendar month × metric. Store the request/export locator and methodology; preserve stable upstream group ID where available, otherwise version the documented group mapping. A rolling “average monthly searches” requires its own metric and averaging window.

**Scope and revision.** Target language and geography describe the plan settings. They supply no observed customer segment, product or unit. Record channel as the specified search network where known, month in the publisher's reporting calendar, zone if documented, retrieval time, and vintage. Exact-looking values remain provider estimates. Distinguish bounded ranges, unavailable history and missing months. Later re-estimates revise the same month and scope; variant regrouping changes the series. [Google Ads historical metrics](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-historical-metrics)

### 4. Search Console performance

**Grain and provenance.** `google_search_console`, exact domain or URL-prefix property × date × search type × aggregation mode × approved filters/grouping × metric. Pilot uses property-level web results grouped solely by date, finalized data. Record the canonical API request or authorized export settings, property, response row/date and retrieval time. Preserve actual response aggregation. Inclusive provider dates become calendar-day half-open ranges in `America/Los_Angeles`, including DST.

**Scope and revision.** All-country property totals have declared aggregate geography only when confirmed by the filter context. Audience language and unit are unknown. Channel is organic Google Search, evidenced by the report. Device totals differ from unknown device data. Segment and product require explicit source evidence. Check dates, numeric domains, rounding, finality and gaps. Date totals and detailed query rows have different grains; summing visible queries can miss anonymized or omitted data. Reconcile API and CSV only at a demonstrably equivalent grain. [Search Analytics query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) · [Performance report](https://support.google.com/webmasters/answer/7576553?hl=en)

### 5. Aggregate inquiries

**Grain and provenance.** `korascale_inquiry_order`, approved aggregate dataset/view version × received calendar period × permitted grouping × eligibility definition. Define the business calendar and timezone with the owner. The export or query version, aggregation bucket, upstream as-of time and collection timestamp provide traceability. Only the producing system sees inquiry identifiers.

**Scope and revision.** An approved upstream product-to-unit map may identify Leisure or Business; retain its version and treatment of shared products. Where order or inquiry attributes were inferred, mark the basis and keep those results out of the observed series. Export only approved geographic, language, segment, product and channel aggregates. Require disclosure checks and a completeness watermark. Explicit zero requires a complete, eligible bucket with permission to release it. Late spam exclusions and deduplication fixes revise an earlier bucket; a new eligibility definition starts a new series.

### 6. Qualitative evidence

**Grain and provenance.** A registered, authorized publisher such as `un_tourism` × stable report/work × stable finding key. Use an upstream finding/table key or a reviewer-assigned anchor with documented mapping. Retain edition or version, public original reference, page/section/paragraph or timestamp, author/publisher, original language, publication date, retrieval time, rights basis and an allowed excerpt or faithful attributed paraphrase. Store analyst interpretation separately from the source assertion and label translations.

**Scope and revision.** Record the period and region actually discussed; an undated observation can have an unknown period even when the report has a publication date. Audience language, segment, product, channel and business unit need their own evidence. Grade locator quality, context, source limitations and corroboration. Duplicate translations or mirrors may share a finding only after original-source reconciliation. Independent publishers retain distinct evidence. Pagination changes update the edition locator on a receipt/revision; a retracted or corrected assertion retains its history. Ambiguous matches go to review.

## Future GA4 reporting contract

The proposed mappings below extend the design for the official web stream when MKT-GA4-01 has verified collection and an owner authorizes reporting. A report row contributes one observation per metric at the exact property, stream selection, reporting period, dimensions and filters requested. Calendar dates use the GA4 property timezone. Store provider aggregates and their precision.

| Proposed hub metric | GA4 Data API field | Statistical meaning and rollup |
| --- | --- | --- |
| `ga4.sessions` | `sessions` | Sessions that began, as reported by GA4. Use the provider total for the requested period and grouping. Grouping by event dimensions can place one session in several rows. |
| `ga4.active_users` | `activeUsers` | Distinct users meeting GA4's active-user criteria within the report scope. Request the total for each period or combined business unit. Adding daily or per-unit user counts can count a person repeatedly. |
| `ga4.web_page_views` | `screenPageViews` | Views on the selected web stream, including repeated page views. The API field can also cover app screen views. Require verified web-stream scope for this mapping. |
| `ga4.event_count` | `eventCount` | Number of recorded event occurrences in the selected scope. Preserve any `eventName` filter or grouping. Repeated occurrences can belong to a single session or inquiry. |
| `ga4.key_events` | `keyEvents` | GA4's reported count or attributed credit for events designated as key, under the applicable counting method. Record the event selection and effective designation period. Preserve decimal credit when the attribution report distributes a key event across interactions. |

Request aggregates again at the required grain when overlapping members, repeated users or attribution rules make summation invalid. A designation change applies from the source's effective date. Preserve the versioned definition and the source vintage for revisions. [GA4 metric and dimension dictionary](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema) · [Google attribution settings](https://support.google.com/analytics/answer/10597962?hl=en)

| Reporting question | Dimension or classification contract |
| --- | --- |
| Where did sessions begin? | `landingPage` is the path of the first page view in a session. Use it for entry-page analysis. Use a separately validated page-path breakdown for pages viewed. Normalize only approved public paths and retain an unknown bucket when the entry page is unavailable. |
| Which country did GA4 report? | Use `countryId` or `country` with geography role “location of reported activity”. Nationality and customer residence require independent evidence. |
| Which sources, media or campaigns acquired sessions? | Use `sessionSource`, `sessionMedium` and compatible `sessionCampaignId` or `sessionCampaignName`. Store stable IDs where available and preserve missing campaign values. First-user dimensions answer a different acquisition question. |
| Which campaigns received credit for key events? | Use compatible event-scoped fields such as `source`, `medium` and `campaignName` with key-event metrics. Store the reporting attribution model and lookback window in the series context. Session-scoped acquisition reports retain their own meaning when reporting attribution settings change. |
| Which business unit owns this observation? | Bind Leisure or Business only from an approved registered dimension or an effective-dated classification rule. For example, an approved entry-path map can classify a session by its landing page. It cannot establish ownership of every event later in that session. Shared or ambiguous paths retain their evidenced scope. |

**Commercial reconciliation.** Keep `gsc.clicks` as Google Search result clicks under the GSC property's own counting rules. Keep `ga4.sessions` as GA4 sessions. Keep `inquiry.accepted_count` as the internal aggregate of distinct accepted inquiries under the approved eligibility policy. Reserve `order.confirmed_count` for distinct internal orders reaching the owner-approved confirmation state, using the first qualifying confirmation period and a documented reversal policy. Its authority is an approved aggregate order dataset. A GA4 lead or purchase key event supplies behavioral evidence only. Any cross-source funnel ratio must name its numerator, denominator, period, timezone and coverage, and disclose differences in population and consent coverage. These four series retain separate IDs, grains and provenance.

## Approved development amendments

Pending migration 029 seeds 31 definitions. The implementation guide lists their exact identifiers and initial release states. [Implemented metric dictionary](MDH-02-implementation.md#metric-dictionary-v1)

The dictionary records proposed statistical contracts separately from source access. A pending definition requires a verified source methodology and a versioned definition before its observations may be accepted. Commercial reservations also require the commercial owner's approval.

| Additional definition | Unit and required interpretation |
| --- | --- |
| Foreign national border arrivals | Crossing events by foreign nationals under the issuing authority's entry rules. Repeat crossings may include the same individual. |
| Visa-free arrivals | Arrivals qualifying under the named exemption policy and effective dates. Capture eligibility and coverage. |
| Inbound tourism expenditure | Currency amount for a defined visitor population and spending boundary, with currency, nominal/real and gross/net basis, valuation period and any conversion source/rate/date. |
| Average length of stay | Nights per qualifying stay, with numerator, denominator and population. Recompute pooled averages from compatible component totals. |
| Business-purpose arrivals | Arrivals meeting the publisher's purpose-of-trip classification. Preserve how purpose was determined. |
| International airline capacity | Scheduled available seats for the specified routes/direction and period. Other capacity measures require their own definition. |
| Average monthly search volume | Estimated searches per month for a named platform, targeting, variant policy and explicit averaging window. |
| Search demand growth | Signed fractional change from an identified comparison period to the current period of the same comparable series. Preserve inputs, both periods and formula. A zero baseline gives an undefined result. |
| Estimated advertising CPC | Estimated currency amount per paid click for the specified market, network and estimation methodology. A bid range is a different measure. |
| Paid competition and organic keyword difficulty | Separate provider-defined advertising competition and organic ranking-difficulty scores. The definition records scale, direction and methodology before activation. |
| Qualified inquiries and confirmed orders | Separate distinct internal entities with approved qualification/confirmation event, deduplication, reporting clock and reversal policy. |
| Revenue, direct costs, gross profit and customer acquisition cost | Separate pending financial contracts. Require approved recognition policy, cost allocation, currency and conversion provenance. Gross profit depends on compatible revenue and direct costs. Acquisition cost also requires an approved new-customer denominator. |

Search intent and KoraScale business relevance are governed interpretations attached to a series. Retain the assigned class, evidence reference, rule version, confidence and review status independently of metric values.

The owner identifies **KoraScale Official Web** at https://www.korascale.com, measurement ID `G-0X9F5QG7Q5` and stream ID `16553200791`. Property ID, reporting timezone, reporting access and tagging behavior await verification. MKT-GA4-01 owns the proposed `generate_lead` event once per successful valid inquiry submission. This behavioral count, the internal accepted/qualified inquiry counts and confirmed orders have independent definitions.
