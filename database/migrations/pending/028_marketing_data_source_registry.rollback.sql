-- Destructive for registry metadata. Export any needed records before reversal.
-- RESTRICT prevents dropping dependent future objects.
BEGIN;
DROP TABLE marketing_hub.data_sources RESTRICT;
DROP TYPE marketing_hub.record_classification RESTRICT;
DROP TYPE marketing_hub.business_unit RESTRICT;
DROP TYPE marketing_hub.research_category RESTRICT;
DROP SCHEMA marketing_hub RESTRICT;
COMMIT;
