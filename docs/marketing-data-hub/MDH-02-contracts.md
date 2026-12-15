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

Currency is null throughout V1. Future monetary definitions must specify currency, nominal/real basis, gross/net basis and conversion provenance. The official source documentation supports the platform definitions. [Google Trends data](https://support.google.com/trends/answer/4365533?hl=en) · [Keyword Planner historical metrics](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-historical-metrics) · [Search Console performance measures](https://support.google.com/webmasters/answer/7576553?hl=en)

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
