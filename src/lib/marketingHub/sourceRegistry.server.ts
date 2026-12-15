import { Pool } from 'pg';

let registryPool: Pool | undefined;

export async function listMarketingDataSources() {
	if (!registryPool) {
		const connectionString = process.env.MARKETING_REGISTRY_DATABASE_URL?.trim();
		if (!connectionString) throw new Error('Marketing registry database is unconfigured');
		registryPool = new Pool({
			connectionString,
			max: 2,
			connectionTimeoutMillis: 5000,
			query_timeout: 10000,
		});
		registryPool.on('error', () => {
			console.error('[marketing-registry] Idle database connection failed');
		});
	}

	const { rows } = await registryPool.query(`
		SELECT source_id, source_name, description, source_category, official_source_url,
		       integration_method, authentication_requirements, configuration_status,
		       connection_status, last_verified_at, supported_markets, supported_languages,
		       available_metrics, update_frequency, expected_data_latency,
		       historical_data_availability, cost_category, usage_and_licensing_restrictions,
		       last_successful_collection, last_attempted_collection, error_status, enabled
		FROM marketing_hub.data_sources
		ORDER BY source_id
	`);
	return rows;
}
