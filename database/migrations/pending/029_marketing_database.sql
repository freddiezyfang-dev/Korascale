-- Apply as a dedicated database owner with CREATEROLE, once, after 028.
BEGIN;
SET LOCAL search_path = pg_catalog, marketing_hub, pg_temp;

CREATE ROLE mdh02_analysis NOLOGIN;
CREATE ROLE mdh02_ingestion NOLOGIN;
CREATE ROLE mdh02_steward NOLOGIN;

CREATE DOMAIN marketing_hub.integration_method AS text CHECK (VALUE IN
  ('official_api','public_research','csv_import','manual_entry','internal_database'));
CREATE TABLE marketing_hub.source_categories (
  source_id text REFERENCES data_sources,
  category research_category,
  PRIMARY KEY (source_id, category)
);
CREATE TABLE marketing_hub.source_methods (
  source_id text REFERENCES data_sources,
  method integration_method,
  PRIMARY KEY (source_id, method)
);
CREATE VIEW marketing_hub.effective_categories AS
  SELECT source_id, source_category AS category FROM data_sources WHERE source_category IS NOT NULL
  UNION SELECT source_id, category FROM source_categories;
CREATE VIEW marketing_hub.effective_methods AS
  SELECT source_id, integration_method AS method FROM data_sources
  UNION SELECT source_id, method FROM source_methods;

-- A database has one owner-selected environment. Callers cannot choose it via a GUC.
CREATE TABLE marketing_hub.database_environment (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  environment text NOT NULL CHECK (environment IN ('development','preview','production'))
);
INSERT INTO marketing_hub.database_environment(environment) VALUES ('development');

CREATE TABLE marketing_hub.datasets (
  dataset_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id text NOT NULL REFERENCES data_sources,
  owner_principal name NOT NULL DEFAULT session_user,
  dataset_key text NOT NULL CHECK (btrim(dataset_key) <> ''),
  upstream_id text NOT NULL CHECK (btrim(upstream_id) <> ''),
  population text NOT NULL CHECK (btrim(population) <> ''),
  methodology text NOT NULL CHECK (btrim(methodology) <> ''),
  calendar text NOT NULL CHECK (btrim(calendar) <> ''),
  reporting_zone text NOT NULL CHECK (btrim(reporting_zone) <> ''),
  -- One immutable, approved report shape per dataset key.
  report_scope jsonb NOT NULL CHECK (jsonb_typeof(report_scope) = 'object'
    AND report_scope ?& ARRAY['grouping','cadence','filters']
    AND jsonb_typeof(report_scope->'grouping') = 'array'
    AND jsonb_typeof(report_scope->'filters') = 'object'
    AND jsonb_typeof(report_scope->'cadence') = 'string'),
  license_ref text NOT NULL CHECK (btrim(license_ref) <> ''),
  retention_days integer NOT NULL CHECK (retention_days > 0),
  restricted boolean NOT NULL DEFAULT false,
  minimum_cell integer CHECK (minimum_cell > 0),
  CHECK (source_id <> 'korascale_inquiry_order' OR
    (minimum_cell IS NOT NULL AND report_scope @> '{"aggregate_only":true}'
     AND report_scope ? 'disclosure_policy')),
  UNIQUE (source_id,dataset_key),
  UNIQUE (dataset_id,source_id)
);
CREATE TABLE marketing_hub.collection_grants (
  grant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id uuid NOT NULL REFERENCES datasets,
  method integration_method NOT NULL,
  principal name NOT NULL,
  environment text NOT NULL CHECK (environment IN ('development','preview','production')),
  purpose text NOT NULL CHECK (btrim(purpose) <> ''),
  approval_ref text NOT NULL CHECK (btrim(approval_ref) <> ''),
  authorized_by name NOT NULL,
  license_ref text NOT NULL CHECK (btrim(license_ref) <> ''),
  verified_at timestamptz NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL CHECK (valid_until > valid_from),
  revoked_at timestamptz,
  UNIQUE (grant_id,dataset_id)
);

CREATE TABLE marketing_hub.metric_definitions (
  metric_id text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  source_id text REFERENCES data_sources,
  status text NOT NULL CHECK (status IN ('verified','proposed','owner_pending')),
  definition text NOT NULL CHECK (btrim(definition) <> ''),
  unit text NOT NULL CHECK (btrim(unit) <> ''),
  basis text NOT NULL CHECK (basis IN ('measured','estimated','derived','normalized_index','qualitative')),
  domain_kind text NOT NULL CHECK (domain_kind IN ('integer','decimal','money','text')),
  minimum numeric,
  maximum numeric CHECK (maximum >= minimum),
  rollup text NOT NULL CHECK (btrim(rollup) <> ''),
  methodology_ref text,
  CHECK (status <> 'verified' OR (source_id IS NOT NULL AND nullif(btrim(methodology_ref),'') IS NOT NULL)),
  PRIMARY KEY (metric_id,version)
);

-- Evidence locations can change without changing the meaning of a member.
CREATE FUNCTION marketing_hub.dimension_identity(dimensions jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT jsonb_object_agg(key, value - ARRAY['evidence_ref','review_ref']) FROM jsonb_each(dimensions)
$$;
CREATE TABLE marketing_hub.series (
  series_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id uuid NOT NULL REFERENCES datasets,
  metric_id text NOT NULL,
  version integer NOT NULL,
  FOREIGN KEY (metric_id,version) REFERENCES metric_definitions,
  -- All six cross-source dimensions plus the approved source report axes.
  dimensions jsonb NOT NULL CHECK (jsonb_typeof(dimensions) = 'object'),
  qualifiers jsonb NOT NULL CHECK (jsonb_typeof(qualifiers) = 'object'),
  statistical_dimensions jsonb GENERATED ALWAYS AS (marketing_hub.dimension_identity(dimensions)) STORED,
  statistical_qualifiers jsonb GENERATED ALWAYS AS (qualifiers - 'conversion_ref') STORED,
  UNIQUE (dataset_id, metric_id, version, statistical_dimensions, statistical_qualifiers),
  UNIQUE (series_id,dataset_id)
);
CREATE TABLE marketing_hub.series_classifications (
  series_id uuid NOT NULL REFERENCES series,
  kind text NOT NULL CHECK (kind IN ('search_intent','business_relevance')),
  rule_version text NOT NULL CHECK (btrim(rule_version) <> ''),
  classification text NOT NULL CHECK (btrim(classification) <> ''),
  evidence_ref text NOT NULL CHECK (btrim(evidence_ref) <> ''),
  confidence numeric NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  review_status text NOT NULL CHECK (review_status IN ('pending','approved','rejected')),
  PRIMARY KEY (series_id,kind,rule_version)
);

-- Stewards admit licensed, privacy-reviewed manifests, not raw files. Only the
-- manifest may carry provenance text. Internal inputs are approved aggregates.
CREATE TABLE marketing_hub.artifacts (
  artifact_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id uuid NOT NULL REFERENCES datasets,
  method integration_method NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  source_ref text NOT NULL CHECK (btrim(source_ref) <> ''),
  edition text NOT NULL CHECK (btrim(edition) <> ''),
  vintage timestamptz NOT NULL,
  collected_at timestamptz NOT NULL,
  published_at timestamptz,
  publication_date date,
  CHECK (published_at IS NULL OR publication_date IS NULL),
  delete_after timestamptz NOT NULL CHECK (delete_after > collected_at),
  restricted boolean NOT NULL DEFAULT false,
  approval_ref text NOT NULL CHECK (btrim(approval_ref) <> ''),
  evidence_text text,
  passage_locator text,
  original_language text,
  publisher text,
  -- Steward has verified the source correction or withdrawal and its vintage.
  revision_approval text CHECK (revision_approval IS NULL OR btrim(revision_approval)<>''),
  -- Smallest contributing population of any released cell on this manifest.
  minimum_contributors integer CHECK (minimum_contributors >= 0),
  reported_basis text CHECK (reported_basis IN ('measured','estimated')),
  quality_flags text[] NOT NULL DEFAULT '{}',
  UNIQUE NULLS NOT DISTINCT (dataset_id,method,digest,edition,passage_locator),
  UNIQUE (artifact_id,dataset_id)
);
ALTER TABLE marketing_hub.series_classifications
  ADD COLUMN evidence_artifact_id uuid REFERENCES marketing_hub.artifacts,
  ADD CHECK (review_status<>'approved' OR evidence_artifact_id IS NOT NULL);
CREATE TABLE marketing_hub.imports (
  import_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id uuid NOT NULL,
  grant_id uuid NOT NULL,
  artifact_id uuid NOT NULL,
  FOREIGN KEY (grant_id,dataset_id) REFERENCES collection_grants(grant_id,dataset_id),
  FOREIGN KEY (artifact_id,dataset_id) REFERENCES artifacts(artifact_id,dataset_id),
  parser_version text NOT NULL CHECK (parser_version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  batch_hash bytea NOT NULL,
  row_count integer NOT NULL CHECK (row_count > 0),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (grant_id,artifact_id,parser_version),
  UNIQUE (import_id,dataset_id)
);
CREATE TABLE marketing_hub.observations (
  identity_key bytea PRIMARY KEY,
  identity_version smallint NOT NULL CHECK (identity_version = 1),
  series_id uuid NOT NULL,
  dataset_id uuid NOT NULL,
  FOREIGN KEY (series_id,dataset_id) REFERENCES series(series_id,dataset_id),
  period daterange,
  CHECK (period IS NULL OR (NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period))),
  UNIQUE (identity_key,dataset_id)
);
CREATE INDEX observations_series_period ON marketing_hub.observations(series_id, period);
CREATE TABLE marketing_hub.observation_revisions (
  identity_key bytea NOT NULL,
  dataset_id uuid NOT NULL,
  revision_no integer NOT NULL CHECK (revision_no > 0),
  import_id uuid NOT NULL,
  FOREIGN KEY (identity_key,dataset_id) REFERENCES observations(identity_key,dataset_id),
  FOREIGN KEY (import_id,dataset_id) REFERENCES imports(import_id,dataset_id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  content jsonb NOT NULL,
  replaces_identity bytea,
  FOREIGN KEY (replaces_identity,dataset_id) REFERENCES observations(identity_key,dataset_id),
  CHECK (replaces_identity IS NULL OR (revision_no=1 AND replaces_identity<>identity_key)),
  PRIMARY KEY (identity_key,revision_no),
  UNIQUE (identity_key,revision_no,dataset_id)
);
CREATE TABLE marketing_hub.observation_receipts (
  import_id uuid NOT NULL,
  dataset_id uuid NOT NULL,
  FOREIGN KEY (import_id,dataset_id) REFERENCES imports(import_id,dataset_id),
  row_locator integer NOT NULL CHECK (row_locator > 0),
  identity_key bytea NOT NULL,
  revision_no integer NOT NULL,
  FOREIGN KEY (identity_key,revision_no,dataset_id)
    REFERENCES observation_revisions(identity_key,revision_no,dataset_id),
  bucket_label text,
  reported_value text,
  PRIMARY KEY (import_id,row_locator,identity_key),
  UNIQUE (import_id,identity_key)
);

CREATE INDEX receipts_identity ON marketing_hub.observation_receipts(identity_key);

-- Definitions only. All source access remains disabled by migration 028.
INSERT INTO marketing_hub.metric_definitions
  (metric_id,version,source_id,status,definition,unit,basis,domain_kind,minimum,maximum,rollup,methodology_ref)
VALUES
  ('market.foreign_national_border_arrivals', 1, NULL, 'proposed', 'Entry crossings of foreign nationals under the issuing authority’s border rules.', 'crossings', 'measured', 'integer', 0, NULL, 'disjoint_only', NULL),
  ('market.international_tourist_arrivals', 1, NULL, 'proposed', 'Arrivals of international overnight tourists under the named series definition.', 'arrivals', 'measured', 'integer', 0, NULL, 'disjoint_only', NULL),
  ('market.visa_free_arrivals', 1, NULL, 'proposed', 'Arrivals under the named visa exemption and eligibility period.', 'arrivals', 'measured', 'integer', 0, NULL, 'disjoint_only', NULL),
  ('market.inbound_tourism_expenditure', 1, NULL, 'proposed', 'Inbound visitor spending under the stated coverage and valuation basis.', 'currency', 'estimated', 'money', 0, NULL, 'disjoint_only', NULL),
  ('market.average_length_of_stay', 1, NULL, 'proposed', 'Qualifying visitor nights divided by qualifying stays.', 'nights_per_stay', 'derived', 'decimal', 0, NULL, 'weighted_components', NULL),
  ('market.business_purpose_arrivals', 1, NULL, 'proposed', 'Arrivals classified as business travel under the named purpose evidence.', 'arrivals', 'measured', 'integer', 0, NULL, 'disjoint_only', NULL),
  ('market.international_airline_capacity', 1, NULL, 'proposed', 'Scheduled international seats for the approved routes and direction.', 'seats', 'estimated', 'integer', 0, NULL, 'disjoint_only', NULL),
  ('keyword.monthly_search_volume', 1, 'google_keyword_planner', 'verified', 'Estimated searches in the target month for a keyword and provider-grouped variants.', 'searches_per_month', 'estimated', 'integer', 0, NULL, 'provider_grain', 'https://developers.google.com/google-ads/api/docs/keyword-planning/generate-historical-metrics'),
  ('keyword.average_monthly_search_volume', 1, 'google_keyword_planner', 'verified', 'Estimated monthly searches averaged over the explicit provider window.', 'searches_per_month', 'estimated', 'decimal', 0, NULL, 'provider_grain', 'https://developers.google.com/google-ads/api/docs/keyword-planning/generate-historical-metrics'),
  ('keyword.demand_growth', 1, NULL, 'proposed', 'Change relative to the comparison period of a comparable series.', 'fraction', 'derived', 'decimal', NULL, NULL, 'provider_grain', NULL),
  ('keyword.estimated_cpc', 1, NULL, 'proposed', 'Estimated currency cost per paid click for the specified network and targeting.', 'currency_per_click', 'estimated', 'money', 0, NULL, 'provider_grain', NULL),
  ('keyword.paid_competition', 1, NULL, 'proposed', 'Provider-defined paid advertiser competition on its documented scale.', 'provider_score', 'estimated', 'decimal', 0, NULL, 'provider_grain', NULL),
  ('keyword.organic_difficulty', 1, NULL, 'proposed', 'Provider-specific organic ranking difficulty under a versioned scoring model.', 'provider_score', 'estimated', 'decimal', 0, NULL, 'provider_grain', NULL),
  ('trends.relative_interest', 1, 'google_trends', 'verified', 'Sampled interest index normalized within the full chart context.', 'index_points', 'normalized_index', 'integer', 0, 100, 'within_chart_only', 'https://support.google.com/trends/answer/4365533'),
  ('gsc.clicks', 1, 'google_search_console', 'verified', 'Google Search clicks for the exact property and aggregation scope.', 'clicks', 'measured', 'integer', 0, NULL, 'disjoint_only', 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query'),
  ('gsc.impressions', 1, 'google_search_console', 'verified', 'Google Search impressions under the recorded aggregation rule.', 'impressions', 'measured', 'integer', 0, NULL, 'disjoint_only', 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query'),
  ('gsc.ctr', 1, 'google_search_console', 'verified', 'Clicks divided by impressions for the same scope.', 'fraction', 'derived', 'decimal', 0, 1, 'ratio_of_totals', 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query'),
  ('gsc.average_position', 1, 'google_search_console', 'verified', 'Provider average topmost position for this scope.', 'position', 'derived', 'decimal', 1, NULL, 'weighted_components', 'https://developers.google.com/webmaster-tools/v1/searchanalytics/query'),
  ('inquiry.accepted_count', 1, 'korascale_inquiry_order', 'owner_pending', 'Distinct eligible accepted inquiries by received period.', 'inquiries', 'measured', 'integer', 0, NULL, 'contract_required', NULL),
  ('inquiry.qualified_count', 1, 'korascale_inquiry_order', 'owner_pending', 'Distinct inquiries passing the approved qualification rule.', 'inquiries', 'measured', 'integer', 0, NULL, 'contract_required', NULL),
  ('order.confirmed_count', 1, 'korascale_inquiry_order', 'owner_pending', 'Distinct orders first reaching the approved confirmation state.', 'orders', 'measured', 'integer', 0, NULL, 'contract_required', NULL),
  ('business.revenue', 1, 'korascale_inquiry_order', 'owner_pending', 'Recognized revenue under the approved recognition policy.', 'currency', 'measured', 'money', NULL, NULL, 'contract_required', NULL),
  ('business.direct_costs', 1, 'korascale_inquiry_order', 'owner_pending', 'Direct costs under the approved allocation policy.', 'currency', 'measured', 'money', NULL, NULL, 'contract_required', NULL),
  ('business.gross_profit', 1, 'korascale_inquiry_order', 'owner_pending', 'Revenue less direct costs on compatible bases.', 'currency', 'derived', 'money', NULL, NULL, 'contract_required', NULL),
  ('business.customer_acquisition_cost', 1, 'korascale_inquiry_order', 'owner_pending', 'Approved acquisition spend divided by new customers.', 'currency_per_customer', 'derived', 'money', NULL, NULL, 'contract_required', NULL),
  ('research.documented_finding', 1, NULL, 'proposed', 'One traceable assertion in an approved report edition.', 'finding', 'qualitative', 'text', NULL, NULL, 'none', NULL),
  ('ga4.sessions', 1, 'google_analytics_4', 'proposed', 'GA4 sessions that began in the specified scope.', 'sessions', 'measured', 'integer', 0, NULL, 'provider_grain', NULL),
  ('ga4.active_users', 1, 'google_analytics_4', 'proposed', 'Distinct GA4 active users at the requested grain.', 'users', 'measured', 'integer', 0, NULL, 'provider_grain', NULL),
  ('ga4.web_page_views', 1, 'google_analytics_4', 'proposed', 'Repeated page views on the verified web stream.', 'views', 'measured', 'integer', 0, NULL, 'provider_grain', NULL),
  ('ga4.event_count', 1, 'google_analytics_4', 'proposed', 'GA4 recorded occurrences of the selected event.', 'events', 'measured', 'integer', 0, NULL, 'provider_grain', NULL),
  ('ga4.key_events', 1, 'google_analytics_4', 'proposed', 'Key events or attributed fractional credit under the applicable rule.', 'key_events', 'measured', 'decimal', 0, NULL, 'provider_grain', NULL);

-- Configuration is registered by a steward. A worker can submit only typed
-- measurements against these approved series and artifact references.
CREATE FUNCTION marketing_hub.has_fields(obj jsonb, fields text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT jsonb_typeof(obj)='object' AND NOT EXISTS (
    SELECT FROM unnest(fields) k WHERE nullif(btrim(obj->>k),'') IS NULL
  )
$$;

CREATE FUNCTION marketing_hub.check_dataset() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE
  scope jsonb := NEW.report_scope;
  axes text[];
BEGIN
  SELECT coalesce(array_agg(DISTINCT k ORDER BY k), ARRAY[]::text[]) INTO axes
    FROM jsonb_array_elements_text(scope->'grouping') k;
  IF to_jsonb(axes) <> scope->'grouping' OR EXISTS (
    SELECT FROM unnest(axes) k WHERE k !~ '^[a-zA-Z][a-zA-Z0-9_]*$'
  ) THEN RAISE EXCEPTION 'report grouping must be a sorted set of named axes'; END IF;
  IF NEW.reporting_zone <> 'unknown' AND NEW.reporting_zone !~ '^[+-](0[0-9]|1[0-3]):[0-5][0-9]$|^[+-]14:00$' AND NOT EXISTS (
    SELECT FROM pg_timezone_names WHERE name=NEW.reporting_zone
  ) THEN RAISE EXCEPTION 'unknown timezone name'; END IF;
  IF NEW.source_id='google_search_console' AND (
    NOT has_fields(scope,ARRAY['aggregation','search_type','data_state'])
    OR NEW.reporting_zone <> 'America/Los_Angeles'
    OR NOT axes <@ ARRAY['date','country','query','page','device']
  ) THEN RAISE EXCEPTION 'incomplete GSC report scope'; END IF;
  IF NEW.source_id='google_trends' AND (NOT has_fields(scope,ARRAY[
    'comparison_set','geo_assignments','window_start','window_end','category','surface','resolution'
  ]) OR jsonb_typeof(scope->'comparison_set') <> 'array'
    OR jsonb_array_length(scope->'comparison_set')=0 OR jsonb_typeof(scope->'geo_assignments') <> 'object'
    OR EXISTS (SELECT FROM jsonb_array_elements(scope->'comparison_set') term
      WHERE jsonb_typeof(term)<>'string' OR btrim(term #>> '{}')='' OR NOT (scope->'geo_assignments') ? (term #>> '{}'))
    OR scope->>'resolution' NOT IN ('day','week','month')
    OR scope->>'resolution' IS DISTINCT FROM scope->>'cadence'
    OR (scope->>'resolution'='week' AND coalesce(scope->>'week_start_dow','') !~ '^[0-6]$')
    OR scope->>'window_start' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    OR scope->>'window_end' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    OR jsonb_array_length(scope->'comparison_set') <> (SELECT count(DISTINCT term) FROM jsonb_array_elements(scope->'comparison_set') term)
    OR EXISTS (SELECT FROM jsonb_each(scope->'geo_assignments') geo
      WHERE NOT (scope->'comparison_set') ? geo.key OR jsonb_typeof(geo.value)<>'string')
    OR (scope->>'window_end')::date < (scope->>'window_start')::date
  ) THEN RAISE EXCEPTION 'incomplete Trends normalization context'; END IF;
  IF NEW.source_id='google_analytics_4' AND (
    NOT has_fields(scope,ARRAY['stream_id','platform','attribution_scope'])
    OR scope->>'attribution_scope' NOT IN ('first_user','session','event','unattributed')
    OR NEW.upstream_id !~ '^[1-9][0-9]*$' OR scope->>'stream_id' !~ '^[1-9][0-9]*$'
    OR scope->>'platform'<>'web' OR NEW.reporting_zone='unknown'
    OR ((scope->'filters'->>'streamId') IS DISTINCT FROM (scope->>'stream_id') AND NOT 'streamId'=ANY(axes))
  ) THEN RAISE EXCEPTION 'incomplete GA4 property report contract'; END IF;
  IF NEW.source_id='korascale_inquiry_order' AND (
    NOT axes <@ ARRAY['date','geography','language','customer_segment','product','channel','business_unit']
    OR NOT has_fields(scope,ARRAY['disclosure_policy'])
  ) THEN RAISE EXCEPTION 'internal reports require approved aggregate dimensions'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER check_dataset BEFORE INSERT ON marketing_hub.datasets
  FOR EACH ROW EXECUTE FUNCTION marketing_hub.check_dataset();

CREATE FUNCTION marketing_hub.check_grant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM datasets d JOIN effective_methods em USING(source_id)
    WHERE d.dataset_id=NEW.dataset_id AND em.method=NEW.method) THEN
    RAISE EXCEPTION 'grant requires a registered dataset method'; END IF;
  NEW.authorized_by := session_user;
  RETURN NEW;
END
$$;
CREATE TRIGGER check_grant BEFORE INSERT ON marketing_hub.collection_grants
  FOR EACH ROW EXECUTE FUNCTION marketing_hub.check_grant();

CREATE FUNCTION marketing_hub.check_series() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE
  d datasets; m metric_definitions; k text; v jsonb; state text;
  required text[] := ARRAY['geography','language','customer_segment','product','channel','business_unit'];
BEGIN
  SELECT * INTO STRICT d FROM datasets WHERE dataset_id=NEW.dataset_id;
  SELECT * INTO STRICT m FROM metric_definitions WHERE metric_id=NEW.metric_id AND version=NEW.version;
  IF m.status <> 'verified' OR m.source_id IS DISTINCT FROM d.source_id THEN
    RAISE EXCEPTION 'source-specific verified metric definition required';
  END IF;
  required := required || ARRAY(SELECT jsonb_array_elements_text(d.report_scope->'grouping') EXCEPT SELECT 'date');
  IF NOT NEW.dimensions ?& required OR NEW.dimensions - required <> '{}' THEN
    RAISE EXCEPTION 'incorrect dimensions for report grain';
  END IF;
  FOR k,v IN SELECT * FROM jsonb_each(NEW.dimensions) LOOP
    state := v->>'state';
    IF NOT has_fields(v,ARRAY['state']) OR state NOT IN ('member','all','unknown','inapplicable') THEN
      RAISE EXCEPTION 'invalid scope state';
    ELSIF state='member' THEN
      IF NOT has_fields(v,ARRAY['value','basis','evidence_ref'])
         OR v->>'basis' NOT IN ('observed','approved_mapping','inferred')
         OR (v->>'basis'<>'observed' AND NOT has_fields(v,ARRAY['rule_version','review_ref']))
         OR (v->>'basis'='inferred' AND d.report_scope->>'classification_scope' IS DISTINCT FROM 'approved_inference')
         OR (k='streamId' AND v->>'value' IS DISTINCT FROM d.report_scope->>'stream_id')
         OR (k='business_unit' AND v->>'value' NOT IN ('korascale_leisure','korascale_business'))
         OR (d.source_id='korascale_inquiry_order' AND v->>'value' !~ '^[a-zA-Z][a-zA-Z0-9_-]{0,47}$') THEN
        RAISE EXCEPTION 'unsupported dimension member or missing evidence';
      END IF;
    ELSIF k='streamId' OR v <> jsonb_build_object('state',state) THEN
      RAISE EXCEPTION 'non-member state cannot carry a classification';
    END IF;
  END LOOP;
  IF m.domain_kind='money' AND (
    NOT has_fields(NEW.qualifiers,ARRAY['currency','amount_basis','gross_net_basis','valuation_period','conversion'])
    OR NEW.qualifiers->>'currency' !~ '^[A-Z]{3}$'
    OR (NEW.qualifiers->>'conversion'<>'native' AND NOT has_fields(NEW.qualifiers,
        ARRAY['source_currency','conversion_rate','conversion_date','conversion_ref']))
  ) THEN RAISE EXCEPTION 'monetary basis and conversion provenance required'; END IF;
  IF (m.metric_id='keyword.demand_growth' AND NOT has_fields(NEW.qualifiers,
      ARRAY['formula','source_series','comparison_period','current_period']))
    OR (m.metric_id='keyword.average_monthly_search_volume' AND NOT has_fields(NEW.qualifiers,
      ARRAY['averaging_start','averaging_end']))
    OR (m.metric_id LIKE 'keyword.%' AND NOT has_fields(NEW.qualifiers,
      ARRAY['platform','keyword_group','target_language','match_policy']))
    OR (d.source_id='google_trends' AND (NOT has_fields(NEW.qualifiers,ARRAY['term_or_topic'])
        OR NOT (d.report_scope->'comparison_set') ? (NEW.qualifiers->>'term_or_topic')))
  THEN RAISE EXCEPTION 'missing source series qualifiers'; END IF;
  IF m.metric_id='keyword.demand_growth' THEN
    IF NOT EXISTS (SELECT FROM series input WHERE input.series_id=(NEW.qualifiers->>'source_series')::uuid
        AND input.dataset_id=d.dataset_id AND input.dimensions=NEW.dimensions
        AND input.metric_id IN ('keyword.monthly_search_volume','keyword.average_monthly_search_volume')
        AND NEW.qualifiers @> input.qualifiers)
      OR NOT has_fields(NEW.qualifiers->'comparison_period',ARRAY['start','end'])
      OR NOT has_fields(NEW.qualifiers->'current_period',ARRAY['start','end'])
      OR (NEW.qualifiers#>>'{comparison_period,start}')::date >= (NEW.qualifiers#>>'{comparison_period,end}')::date
      OR (NEW.qualifiers#>>'{current_period,start}')::date >= (NEW.qualifiers#>>'{current_period,end}')::date
    THEN RAISE EXCEPTION 'growth requires comparable input series and explicit periods'; END IF;
  END IF;
  IF m.domain_kind='text' AND NOT has_fields(NEW.qualifiers,ARRAY['evidence_key']) THEN
    RAISE EXCEPTION 'finding requires a stable assertion key'; END IF;
  IF m.domain_kind='money' AND NEW.qualifiers->>'conversion'<>'native' AND (
      NEW.qualifiers->>'source_currency' !~ '^[A-Z]{3}$' OR (NEW.qualifiers->>'conversion_rate')::numeric<=0
      OR NOT isfinite((NEW.qualifiers->>'conversion_date')::date)) THEN
    RAISE EXCEPTION 'invalid monetary conversion'; END IF;
  IF m.metric_id='keyword.average_monthly_search_volume' AND
    (NEW.qualifiers->>'averaging_end')::date <= (NEW.qualifiers->>'averaging_start')::date THEN
    RAISE EXCEPTION 'invalid averaging window'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER check_series BEFORE INSERT ON marketing_hub.series
  FOR EACH ROW EXECUTE FUNCTION marketing_hub.check_series();

CREATE FUNCTION marketing_hub.check_artifact() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE d datasets;
BEGIN
  SELECT * INTO STRICT d FROM datasets WHERE dataset_id=NEW.dataset_id;
  IF NEW.vintage > NEW.collected_at OR NEW.collected_at > clock_timestamp()
     OR (NEW.evidence_text IS NOT NULL AND (d.source_id='korascale_inquiry_order'
         OR nullif(btrim(NEW.passage_locator),'') IS NULL OR nullif(btrim(NEW.original_language),'') IS NULL
         OR nullif(btrim(NEW.publisher),'') IS NULL))
     OR NEW.delete_after > NEW.collected_at + make_interval(days=>d.retention_days) THEN
    RAISE EXCEPTION 'artifact violates time, privacy or retention contract';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER check_artifact BEFORE INSERT ON marketing_hub.artifacts
  FOR EACH ROW EXECUTE FUNCTION marketing_hub.check_artifact();

CREATE FUNCTION marketing_hub.check_access(gid uuid, aid uuid, lock_policy boolean) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE g collection_grants; a artifacts; d datasets; s data_sources; env text; permitted boolean;
BEGIN
  IF lock_policy THEN
    -- Lock the current policy versions through transaction completion. A concurrent
    -- uncommitted revocation is waited out and a committed revocation is observed.
    PERFORM FROM collection_grants WHERE grant_id=gid FOR SHARE;
    PERFORM FROM artifacts WHERE artifact_id=aid FOR SHARE;
  END IF;
  SELECT * INTO STRICT g FROM collection_grants WHERE grant_id=gid;
  SELECT * INTO STRICT a FROM artifacts WHERE artifact_id=aid;
  IF lock_policy THEN
    PERFORM FROM datasets WHERE dataset_id=g.dataset_id FOR SHARE;
    PERFORM FROM data_sources WHERE source_id=(SELECT source_id FROM datasets WHERE dataset_id=g.dataset_id) FOR SHARE;
    PERFORM FROM database_environment FOR SHARE;
    PERFORM FROM source_methods WHERE source_id=(SELECT source_id FROM datasets WHERE dataset_id=g.dataset_id)
      AND method=g.method FOR SHARE;
  END IF;
  SELECT * INTO STRICT d FROM datasets WHERE dataset_id=g.dataset_id;
  SELECT * INTO STRICT s FROM data_sources WHERE source_id=d.source_id;
  SELECT environment INTO STRICT env FROM database_environment;
  SELECT EXISTS(SELECT FROM effective_methods WHERE source_id=s.source_id AND method=g.method) INTO permitted;
  IF NOT (s.enabled AND s.configuration_status='configured' AND s.connection_status='connected'
    AND s.last_verified_at IS NOT NULL AND s.last_verified_at <= clock_timestamp()
    AND permitted AND g.method=a.method AND g.principal=session_user AND g.environment=env
    AND g.verified_at <= a.collected_at AND a.collected_at >= g.valid_from AND g.revoked_at IS NULL
    AND clock_timestamp() >= g.valid_from AND clock_timestamp() < g.valid_until
    AND g.license_ref=d.license_ref AND NOT d.restricted AND NOT a.restricted
    AND a.dataset_id=d.dataset_id AND a.delete_after > clock_timestamp()) THEN
    RAISE EXCEPTION 'collection authorization denied' USING ERRCODE='42501';
  END IF;
  RETURN d.dataset_id;
END
$$;

CREATE FUNCTION marketing_hub.check_import_commit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
BEGIN
  PERFORM check_access(NEW.grant_id,NEW.artifact_id,true);
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER verify_import_at_commit AFTER INSERT OR UPDATE ON marketing_hub.imports
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION marketing_hub.check_import_commit();

CREATE FUNCTION marketing_hub.validate_measurement(body jsonb, m metric_definitions, d datasets, a artifacts)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE state text := body->>'state'; field text; n numeric;
BEGIN
  IF NOT has_fields(body,ARRAY['state','completeness','quality','reason'])
     OR body - ARRAY['state','value','lower','upper','lower_inclusive','upper_inclusive','completeness','quality','reason'] <> '{}'
     OR state NOT IN ('present','missing','unavailable','undefined','suppressed','bounded','withdrawn')
     OR body->>'quality' NOT IN ('accepted','qualified')
     OR body->>'completeness' NOT IN ('complete_for_scope','partial','unknown')
     OR body->>'reason' NOT IN ('source_report','provider_correction','retraction','disclosure','gap',
                               'zero_denominator','low_volume','partial_release','unavailable') THEN
    RAISE EXCEPTION 'invalid measurement envelope';
  END IF;
  FOREACH field IN ARRAY ARRAY['lower','upper'] LOOP
    IF (body ? field) <> (body ? (field||'_inclusive')) OR
       (body ? field AND jsonb_typeof(body->(field||'_inclusive')) IS DISTINCT FROM 'boolean') THEN
      RAISE EXCEPTION 'bounds require explicit inclusivity'; END IF;
  END LOOP;
  IF state='present' AND d.source_id='korascale_inquiry_order' AND
     (a.minimum_contributors IS NULL OR a.minimum_contributors < d.minimum_cell) THEN
    RAISE EXCEPTION 'aggregate release below disclosure threshold'; END IF;
  IF (state='withdrawn') <> (body->>'reason'='retraction') THEN RAISE EXCEPTION 'withdrawal requires retraction'; END IF;
  IF state='present' AND m.domain_kind='text' THEN
    IF nullif(btrim(a.evidence_text),'') IS NULL OR body ?| ARRAY['value','lower','upper'] THEN
      RAISE EXCEPTION 'finding requires approved artifact evidence';
    END IF;
    RETURN body || jsonb_build_object('evidence',a.evidence_text);
  END IF;
  IF state='present' THEN
    IF NOT body ? 'value' OR body ?| ARRAY['lower','upper'] THEN RAISE EXCEPTION 'exact value required'; END IF;
  ELSIF state='bounded' THEN
    IF body ? 'value' OR NOT body ?| ARRAY['lower','upper'] OR m.domain_kind='text'
       OR d.source_id='korascale_inquiry_order' THEN RAISE EXCEPTION 'invalid report bounds'; END IF;
  ELSIF body ?| ARRAY['value','lower','upper'] THEN RAISE EXCEPTION 'absence state carries a value';
  END IF;
  FOREACH field IN ARRAY ARRAY['value','lower','upper'] LOOP
    IF body ? field THEN
      IF jsonb_typeof(body->field) IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'numeric value required'; END IF;
      n := (body->>field)::numeric;
      IF (m.domain_kind='integer' AND n<>trunc(n)) OR n<m.minimum OR n>m.maximum THEN
        RAISE EXCEPTION 'metric outside defined domain';
      END IF;
      IF d.minimum_cell IS NOT NULL AND m.domain_kind='integer'
         AND n>0 AND n<d.minimum_cell THEN RAISE EXCEPTION 'small cell must be suppressed'; END IF;
    END IF;
  END LOOP;
  IF (body->>'lower')::numeric > (body->>'upper')::numeric OR
     ((body->>'lower')::numeric=(body->>'upper')::numeric AND
      NOT ((body->>'lower_inclusive')::boolean AND (body->>'upper_inclusive')::boolean)) THEN
    RAISE EXCEPTION 'empty or reversed bounds'; END IF;
  RETURN body;
END
$$;

-- Effective coverage is the intersection of the provider bucket and the chart's
-- inclusive date window. An approved weekly anchor uses PostgreSQL DOW (Sun=0).
CREATE FUNCTION marketing_hub.check_trends_bucket(scope jsonb, first_day date, until_day date, item jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  nominal_start date := first_day;
  nominal_end date;
  body jsonb := item->'measurement';
  label text := item->>'bucket_label';
  reported text := item->>'reported_value';
BEGIN
  CASE scope->>'resolution'
    WHEN 'day' THEN nominal_end := nominal_start+1;
    WHEN 'week' THEN
      nominal_start := first_day - mod(extract(dow FROM first_day)::int-(scope->>'week_start_dow')::int+7,7);
      nominal_end := nominal_start+7;
    WHEN 'month' THEN
      nominal_start := date_trunc('month', first_day::timestamp)::date;
      nominal_end := (nominal_start + interval '1 month')::date;
  END CASE;
  IF until_day<=first_day OR first_day<>greatest(nominal_start,(scope->>'window_start')::date)
    OR until_day<>least(nominal_end,(scope->>'window_end')::date+1) THEN
    RAISE EXCEPTION 'period disagrees with source bucket or chart window'; END IF;
  IF (first_day<>nominal_start OR until_day<>nominal_end) AND
    (body->>'completeness' IS DISTINCT FROM 'partial' OR body->>'quality' IS DISTINCT FROM 'qualified') THEN
    RAISE EXCEPTION 'clipped bucket requires qualified partial coverage'; END IF;
  IF jsonb_typeof(item->'bucket_label') IS DISTINCT FROM 'string' OR btrim(label)='' OR
    length(label)>128 OR label ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'source bucket label required'; END IF;
  IF item ? 'reported_value' THEN
    IF jsonb_typeof(item->'reported_value') IS DISTINCT FROM 'string' OR length(reported)>32 THEN
      RAISE EXCEPTION 'invalid reported value'; END IF;
    CASE body->>'state'
      WHEN 'present' THEN
        IF reported !~ '^[0-9]+([.][0-9]+)?$' OR reported::numeric<>(body->>'value')::numeric THEN
          RAISE EXCEPTION 'reported value disagrees with index'; END IF;
      WHEN 'bounded' THEN
        IF reported<>'<1' OR (body->>'upper')::numeric IS DISTINCT FROM 1 OR
          (body->>'upper_inclusive')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'invalid reported bound'; END IF;
      WHEN 'missing' THEN
        IF reported<>'' THEN RAISE EXCEPTION 'invalid missing marker'; END IF;
      ELSE RAISE EXCEPTION 'unexpected reported value for state';
    END CASE;
  END IF;
END
$$;

CREATE FUNCTION marketing_hub.record_measurement(i imports, a artifacts, d datasets, item jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE
  s series; m metric_definitions; ob observations; previous observation_revisions;
  latest_vintage timestamptz; key bytea; period_range daterange; body jsonb; rev integer; pos integer;
  start_day date; end_day date; replaces bytea;
BEGIN
  IF NOT has_fields(item,ARRAY['series_id','locator','measurement']) OR
     item - ARRAY['series_id','locator','start','end','measurement','replaces','bucket_label','reported_value'] <> '{}' OR
     jsonb_typeof(item->'locator') <> 'number' THEN RAISE EXCEPTION 'invalid import row'; END IF;
  IF item ? 'replaces' THEN
    IF (item->>'replaces') IS NULL OR item->>'replaces' !~ '^[0-9a-f]{64}$'
       OR a.revision_approval IS NULL OR item->'measurement'->>'state'='withdrawn' THEN
      RAISE EXCEPTION 'invalid replacement identity'; END IF;
    replaces := decode(item->>'replaces','hex');
  END IF;
  pos := (item->>'locator')::integer;
  SELECT * INTO STRICT s FROM series WHERE series_id=(item->>'series_id')::uuid AND dataset_id=d.dataset_id;
  SELECT * INTO STRICT m FROM metric_definitions WHERE metric_id=s.metric_id AND version=s.version;
  IF item ?| ARRAY['start','end'] THEN
    IF NOT has_fields(item,ARRAY['start','end']) OR item->>'start' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR item->>'end' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'ISO calendar dates required'; END IF;
    start_day := (item->>'start')::date;
    end_day := (item->>'end')::date;
    IF d.source_id='google_trends' THEN
      PERFORM check_trends_bucket(d.report_scope,start_day,end_day,item);
    ELSIF end_day<=start_day OR (d.report_scope->>'cadence'='day' AND end_day<>start_day+1)
      OR (d.report_scope->>'cadence'='month' AND (extract(day FROM start_day)<>1
      OR end_day<>start_day + interval '1 month')) THEN RAISE EXCEPTION 'invalid observation period'; END IF;

    period_range := daterange(start_day,end_day,'[)');
  ELSIF m.domain_kind<>'text' THEN RAISE EXCEPTION 'quantitative observation needs a period';
  END IF;
  IF d.source_id<>'google_trends' AND item ?| ARRAY['bucket_label','reported_value'] THEN
    RAISE EXCEPTION 'unexpected Trends receipt fields'; END IF;
  IF m.metric_id='keyword.demand_growth' AND (
     (s.qualifiers#>>'{current_period,start}')::date <> start_day OR
     (s.qualifiers#>>'{current_period,end}')::date <> end_day) THEN
    RAISE EXCEPTION 'growth observation period differs from current comparison period'; END IF;
  body := validate_measurement(item->'measurement',m,d,a);
  IF a.reported_basis IS NOT NULL THEN
    IF m.basis NOT IN ('measured','estimated') OR m.metric_id NOT LIKE 'market.%' THEN
      RAISE EXCEPTION 'source basis override requires a market series with measured or estimated values'; END IF;
    body := body || jsonb_build_object('basis',a.reported_basis);
  END IF;
  IF cardinality(a.quality_flags)>0 THEN
    body := body || jsonb_build_object('quality_flags',ARRAY(SELECT DISTINCT flag FROM unnest(a.quality_flags) flag ORDER BY flag));
  END IF;
  -- The registered dataset and series contracts are immutable. Only source
  -- identity fields enter this hash; receipts and values are stored separately.
  key := sha256(convert_to(jsonb_build_array(1,d.source_id,d.dataset_key,d.population,d.methodology,
    d.upstream_id,d.reporting_zone,d.calendar,d.report_scope,m.metric_id,m.version,s.statistical_dimensions,s.statistical_qualifiers,
    item->>'start',item->>'end')::text,'UTF8'));
  INSERT INTO observations(identity_key,identity_version,series_id,dataset_id,period)
    VALUES(key,1,s.series_id,d.dataset_id,period_range) ON CONFLICT DO NOTHING;
  SELECT * INTO STRICT ob FROM observations WHERE identity_key=key FOR UPDATE;
  IF ob.series_id<>s.series_id OR ob.period IS DISTINCT FROM period_range THEN RAISE EXCEPTION 'identity collision'; END IF;
  SELECT * INTO previous FROM observation_revisions WHERE identity_key=key ORDER BY revision_no DESC LIMIT 1;
  rev := coalesce(previous.revision_no,0);
  IF rev>0 AND replaces IS NOT NULL THEN RAISE EXCEPTION 'replacement requires a new identity'; END IF;
  IF (previous.content - 'reason') IS DISTINCT FROM (body - 'reason')
     OR (rev>0 AND previous.content->>'state' IN ('missing','undefined','unavailable','suppressed')
         AND previous.content->>'reason' IS DISTINCT FROM body->>'reason') THEN
    SELECT max(art.vintage) INTO latest_vintage FROM observation_receipts rc
      JOIN imports im USING(import_id) JOIN artifacts art USING(artifact_id) WHERE rc.identity_key=key;
    IF rev=0 AND body->>'state'='withdrawn' THEN RAISE EXCEPTION 'withdrawal requires a predecessor'; END IF;
    IF rev>0 AND (a.vintage<=latest_vintage OR a.revision_approval IS NULL) THEN
      RAISE EXCEPTION 'stale, conflicting or unverified correction requires reconciliation';
    END IF;
    IF rev>0 AND d.source_id='google_trends' AND body->>'state'<>'withdrawn'
       AND body->>'quality'<>'qualified' THEN RAISE EXCEPTION 'revised Trends sample requires qualification'; END IF;
    rev := rev+1;
    INSERT INTO observation_revisions(identity_key,dataset_id,revision_no,import_id,content,replaces_identity)
      VALUES(key,d.dataset_id,rev,i.import_id,body,replaces);
  END IF;
  INSERT INTO observation_receipts(import_id,dataset_id,row_locator,identity_key,revision_no,bucket_label,reported_value)
    VALUES(i.import_id,d.dataset_id,pos,key,rev,item->>'bucket_label',item->>'reported_value');
END
$$;

CREATE FUNCTION marketing_hub.accept_import(gid uuid, aid uuid, parser text, batch jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, marketing_hub, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  did uuid; a artifacts; d datasets; i imports; item jsonb; ordered jsonb; payload_hash bytea;
BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'ingestion requires read committed isolation'; END IF;
  did := check_access(gid,aid,false);
  IF jsonb_typeof(batch) IS DISTINCT FROM 'array' OR jsonb_array_length(batch) NOT BETWEEN 1 AND 10000
     OR parser IS NULL OR parser !~ '^v[0-9]{1,5}(\.[0-9]{1,5}){0,2}$' THEN RAISE EXCEPTION 'invalid import batch'; END IF;
  SELECT jsonb_agg(x ORDER BY x->>'series_id',x->>'start',x->>'end',x->>'locator')
    INTO ordered FROM jsonb_array_elements(batch) x;
  payload_hash := sha256(convert_to(ordered::text,'UTF8'));
  INSERT INTO imports(dataset_id,grant_id,artifact_id,parser_version,batch_hash,row_count)
    VALUES(did,gid,aid,parser,payload_hash,jsonb_array_length(batch))
    ON CONFLICT (grant_id,artifact_id,parser_version) DO NOTHING RETURNING * INTO i;
  IF NOT FOUND THEN
    SELECT * INTO STRICT i FROM imports WHERE grant_id=gid AND artifact_id=aid AND parser_version=parser;
    IF i.batch_hash<>payload_hash THEN RAISE EXCEPTION 'conflicting replay'; END IF;
    PERFORM check_access(gid,aid,true);
    RETURN i.import_id;
  END IF;
  SELECT * INTO STRICT d FROM datasets WHERE dataset_id=did;
  SELECT * INTO STRICT a FROM artifacts WHERE artifact_id=aid;
  FOR item IN SELECT * FROM jsonb_array_elements(ordered) LOOP
    PERFORM record_measurement(i,a,d,item);
  END LOOP;
  IF EXISTS (SELECT FROM observation_revisions replacement WHERE replacement.import_id=i.import_id
      AND replacement.replaces_identity IS NOT NULL AND NOT EXISTS (
        SELECT FROM observation_revisions withdrawal WHERE withdrawal.import_id=i.import_id
        AND withdrawal.identity_key=replacement.replaces_identity AND withdrawal.content->>'state'='withdrawn'
      )) THEN RAISE EXCEPTION 'replacement needs a withdrawal in the same import'; END IF;
  PERFORM check_access(gid,aid,false);
  RETURN i.import_id;
END
$$;

-- Rank before applying withdrawal and license restrictions so that an earlier
-- revision cannot silently replace a withdrawn or restricted current result.
CREATE VIEW marketing_hub.revision_history WITH (security_barrier=true) AS
SELECT o.identity_key,o.identity_version,o.period,s.series_id,d.dataset_id,d.dataset_key,d.source_id,
       d.upstream_id,d.population,d.methodology,d.calendar,d.reporting_zone,d.report_scope,s.dimensions,s.qualifiers,
       s.metric_id,s.version,m.unit,coalesce(r.content->>'basis',m.basis) AS basis,m.rollup,r.revision_no,r.content,r.recorded_at,
       a.source_ref,a.edition,a.published_at,a.publication_date,a.collected_at,a.vintage,a.quality_flags,
       i.import_id,i.grant_id,i.parser_version,a.artifact_id,a.digest AS artifact_digest,a.method,
       rc.row_locator,rc.bucket_label,rc.reported_value,r.replaces_identity,a.passage_locator,a.original_language,a.publisher
FROM observation_revisions r JOIN observations o USING(identity_key)
JOIN series s ON s.series_id=o.series_id JOIN datasets d ON d.dataset_id=s.dataset_id
JOIN metric_definitions m ON m.metric_id=s.metric_id AND m.version=s.version
JOIN imports i ON i.import_id=r.import_id JOIN artifacts a ON a.artifact_id=i.artifact_id
JOIN observation_receipts rc ON rc.import_id=i.import_id AND rc.identity_key=r.identity_key
-- Rights are evaluated for each new analytical statement. A transaction-wide
-- snapshot may predate a committed restriction, so it cannot release history.
WHERE current_setting('transaction_isolation')='read committed'
  AND NOT d.restricted AND NOT a.restricted AND a.delete_after>statement_timestamp();

CREATE FUNCTION marketing_hub.observations_as_of(cutoff timestamptz)
RETURNS SETOF marketing_hub.revision_history LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
  WITH latest AS (
    SELECT DISTINCT ON (identity_key) identity_key, revision_no FROM observation_revisions
    WHERE recorded_at <= cutoff ORDER BY identity_key,revision_no DESC
  )
  SELECT h.* FROM latest JOIN revision_history h USING(identity_key,revision_no)
  WHERE h.content->>'state'<>'withdrawn'
$$;
CREATE VIEW marketing_hub.current_observations AS SELECT * FROM observations_as_of(statement_timestamp());

CREATE VIEW marketing_hub.approved_classifications WITH (security_barrier=true) AS
  SELECT DISTINCT c.* FROM series_classifications c JOIN current_observations o USING (series_id)
  JOIN artifacts a ON a.artifact_id=c.evidence_artifact_id AND a.dataset_id=o.dataset_id
  WHERE c.review_status='approved' AND NOT a.restricted AND a.delete_after>statement_timestamp();

-- Only additive series with exact, complete observations on a contiguous
-- partition can use this operation. Never combine multiple series or populations.
CREATE FUNCTION marketing_hub.sum_disjoint_series(sid uuid, requested daterange, cutoff timestamptz)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, marketing_hub, pg_temp AS $$
DECLARE cursor_day date := lower(requested); total numeric := 0; row_data revision_history; partition_basis text;
BEGIN
  IF requested IS NULL OR isempty(requested) OR lower_inf(requested) OR upper_inf(requested) THEN
    RAISE EXCEPTION 'finite period required'; END IF;
  FOR row_data IN SELECT * FROM observations_as_of(cutoff)
    WHERE series_id=sid AND period && requested ORDER BY lower(period),upper(period)
  LOOP
    IF (partition_basis IS NOT NULL AND partition_basis<>row_data.basis) OR row_data.rollup<>'disjoint_only' OR row_data.content->>'state'<>'present'
      OR row_data.content->>'quality'<>'accepted' OR row_data.content->>'completeness'<>'complete_for_scope'
      OR (row_data.source_id='google_search_console' AND row_data.report_scope->>'data_state'<>'final')
      OR lower(row_data.period)<>cursor_day OR NOT row_data.period <@ requested THEN
      RAISE EXCEPTION 'series cannot be summed over this partition'; END IF;
    total := total+(row_data.content->>'value')::numeric;
    cursor_day := upper(row_data.period);
    partition_basis := row_data.basis;
  END LOOP;
  IF cursor_day<>upper(requested) THEN RAISE EXCEPTION 'incomplete partition'; END IF;
  RETURN total;
END
$$;
REVOKE ALL ON FUNCTION marketing_hub.sum_disjoint_series(uuid,daterange,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION marketing_hub.sum_disjoint_series(uuid,daterange,timestamptz) TO mdh02_analysis;

-- No base-table writes for collector or analyst. A schema reader from 028
-- receives no grant on these objects. All internal definer helpers are private.
REVOKE ALL ON FUNCTION marketing_hub.dimension_identity(jsonb),marketing_hub.check_trends_bucket(jsonb,date,date,jsonb),
  marketing_hub.accept_import(uuid,uuid,text,jsonb),
  marketing_hub.check_import_commit(),marketing_hub.observations_as_of(timestamptz),
  marketing_hub.record_measurement(imports,artifacts,datasets,jsonb),
  marketing_hub.validate_measurement(jsonb,metric_definitions,datasets,artifacts),
  marketing_hub.check_access(uuid,uuid,boolean),marketing_hub.check_series(),
  marketing_hub.check_dataset(),marketing_hub.check_grant(),marketing_hub.check_artifact(),marketing_hub.has_fields(jsonb,text[]) FROM PUBLIC;
GRANT USAGE ON SCHEMA marketing_hub TO mdh02_ingestion,mdh02_analysis,mdh02_steward;
GRANT EXECUTE ON FUNCTION marketing_hub.accept_import(uuid,uuid,text,jsonb) TO mdh02_ingestion;
GRANT EXECUTE ON FUNCTION marketing_hub.observations_as_of(timestamptz) TO mdh02_analysis;
GRANT SELECT ON marketing_hub.current_observations,marketing_hub.revision_history,marketing_hub.approved_classifications,
  marketing_hub.effective_categories,marketing_hub.effective_methods,marketing_hub.metric_definitions
  TO mdh02_analysis;
GRANT SELECT ON marketing_hub.effective_methods,marketing_hub.data_sources,marketing_hub.source_categories,marketing_hub.source_methods,
  marketing_hub.datasets,marketing_hub.collection_grants,marketing_hub.metric_definitions,
  marketing_hub.series,marketing_hub.series_classifications,marketing_hub.artifacts,
  marketing_hub.imports,marketing_hub.observation_receipts TO mdh02_steward;
GRANT INSERT ON marketing_hub.source_categories,marketing_hub.source_methods,marketing_hub.datasets,
  marketing_hub.collection_grants,marketing_hub.metric_definitions,marketing_hub.series,
  marketing_hub.series_classifications,marketing_hub.artifacts TO mdh02_steward;
GRANT DELETE ON marketing_hub.source_categories,marketing_hub.source_methods TO mdh02_steward;
GRANT UPDATE (configuration_status,connection_status,last_verified_at,enabled) ON marketing_hub.data_sources TO mdh02_steward;
GRANT UPDATE (revoked_at) ON marketing_hub.collection_grants TO mdh02_steward;
GRANT UPDATE (restricted) ON marketing_hub.datasets, marketing_hub.artifacts TO mdh02_steward;
GRANT UPDATE (review_status,evidence_artifact_id) ON marketing_hub.series_classifications TO mdh02_steward;
GRANT EXECUTE ON FUNCTION marketing_hub.has_fields(jsonb,text[]),marketing_hub.dimension_identity(jsonb) TO mdh02_steward;
COMMIT;
