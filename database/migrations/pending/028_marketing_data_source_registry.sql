-- MDH-01. Apply once to a dedicated development/preview marketing database.
-- A pre-existing schema is a conflict. A failed run rolls back the whole unit.
BEGIN;

CREATE SCHEMA marketing_hub;
REVOKE ALL ON SCHEMA marketing_hub FROM PUBLIC;

CREATE TYPE marketing_hub.research_category AS ENUM (
  'market_intelligence', 'search_demand', 'consumer_behavior', 'social_listening',
  'competitor_intelligence', 'business_environment', 'website_and_seo_performance',
  'brand_and_channel_performance', 'sales_funnel', 'business_and_profitability'
);
CREATE TYPE marketing_hub.business_unit AS ENUM ('korascale_leisure', 'korascale_business');
-- Shared vocabulary for future observations. Every dimension can be unknown.
CREATE TYPE marketing_hub.record_classification AS (
  geography text, language text, time_period daterange, customer_segment text,
  product text, channel text, business_unit marketing_hub.business_unit
);

CREATE TABLE marketing_hub.data_sources (
  source_id text PRIMARY KEY CHECK (source_id ~ '^[a-z][a-z0-9_]*$'),
  source_name text NOT NULL CHECK (btrim(source_name) <> ''),
  description text NOT NULL CHECK (btrim(description) <> ''),
  source_category marketing_hub.research_category,
  official_source_url text CHECK (official_source_url ~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~%/-]*)?$'),
  integration_method text NOT NULL CHECK (integration_method IN
    ('official_api', 'public_research', 'csv_import', 'manual_entry', 'internal_database')),
  authentication_requirements text,
  configuration_status text NOT NULL DEFAULT 'unconfigured'
    CHECK (configuration_status IN ('unconfigured', 'configured')),
  connection_status text NOT NULL DEFAULT 'pending_verification'
    CHECK (connection_status IN ('pending_verification', 'connected', 'failed')),
  last_verified_at timestamptz,
  supported_markets text[],
  supported_languages text[],
  available_metrics text[],
  update_frequency text,
  expected_data_latency text,
  historical_data_availability text,
  cost_category text CHECK (cost_category IN ('free', 'paid', 'mixed', 'internal')),
  usage_and_licensing_restrictions text,
  last_successful_collection timestamptz,
  last_attempted_collection timestamptz,
  error_status text CHECK (error_status IN
    ('authentication', 'permission', 'rate_limit', 'upstream', 'validation', 'other')),
  enabled boolean NOT NULL DEFAULT false,
  CHECK (configuration_status = 'configured' OR connection_status = 'pending_verification'),
  CHECK (connection_status <> 'connected' OR last_verified_at IS NOT NULL),
  CHECK (last_successful_collection IS NULL OR
    (last_attempted_collection IS NOT NULL AND last_successful_collection <= last_attempted_collection))
);
REVOKE ALL ON TABLE marketing_hub.data_sources FROM PUBLIC;

-- The method is a proposed access path. No seed asserts access or verified coverage.
INSERT INTO marketing_hub.data_sources
  (source_id, source_name, description, source_category, official_source_url,
   integration_method, authentication_requirements)
VALUES
  ('google_trends', 'Google Trends', 'Public search-interest research by topic and region.',
   'search_demand', 'https://trends.google.com/trends/', 'public_research', NULL),
  ('google_keyword_planner', 'Google Keyword Planner', 'Keyword planning research from Google Ads.',
   'search_demand', 'https://ads.google.com/home/tools/keyword-planner/', 'csv_import', 'Authorized Google Ads export'),
  ('google_search_console', 'Google Search Console', 'Organic Google Search performance for a site property.',
   'website_and_seo_performance', 'https://search.google.com/search-console/about', 'official_api', 'Google authorization for the selected property'),
  ('google_analytics_4', 'Google Analytics 4', 'Website usage and event reporting for a GA4 property.',
   'consumer_behavior', 'https://developers.google.com/analytics/devguides/reporting/data/v1', 'official_api', 'Google authorization for the selected GA4 property'),
  ('china_nia', 'National Immigration Administration of China', 'Official immigration statistics and policy releases.',
   'business_environment', 'https://www.nia.gov.cn/', 'public_research', NULL),
  ('un_tourism', 'UN Tourism', 'International tourism statistics and research publications.',
   'market_intelligence', 'https://www.untourism.int/', 'public_research', NULL),
  ('youtube', 'YouTube', 'Video and channel performance research.',
   'brand_and_channel_performance', 'https://www.youtube.com/', 'official_api', 'Google API authorization appropriate to the selected dataset'),
  ('instagram', 'Instagram', 'Owned account and content performance research.',
   'brand_and_channel_performance', 'https://www.instagram.com/', 'official_api', 'Approved account and application permissions'),
  ('linkedin', 'LinkedIn', 'Organization and content performance research.',
   'brand_and_channel_performance', 'https://www.linkedin.com/', 'csv_import', 'Authorized organization export'),
  ('reddit', 'Reddit', 'Community discussion and audience research.',
   'social_listening', 'https://www.reddit.com/', 'official_api', 'Approved Reddit API access'),
  ('semrush', 'Semrush', 'Third-party search and competitive research.',
   'competitor_intelligence', 'https://www.semrush.com/', 'csv_import', 'Authorized account export'),
  ('ahrefs', 'Ahrefs', 'Third-party backlink and organic search research.',
   'competitor_intelligence', 'https://ahrefs.com/', 'csv_import', 'Authorized account export'),
  ('competitor_websites', 'Competitor Websites', 'Research from individually identified competitor sites.',
   'competitor_intelligence', NULL, 'public_research', NULL),
  ('korascale_inquiry_order', 'KoraScale Inquiry and Order Data', 'Potential source of approved aggregate inquiry and order measures.',
   'sales_funnel', NULL, 'internal_database', 'Requires an approved aggregate-only data interface');

COMMIT;
