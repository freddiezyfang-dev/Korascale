import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const pool = vi.hoisted(() => ({ query: vi.fn(), on: vi.fn() }));
vi.mock('pg', () => ({ Pool: vi.fn(() => pool) }));
import { Pool } from 'pg';

const base = 'database/migrations/pending/028_marketing_data_source_registry';
const apply = readFileSync(base + '.sql', 'utf8');
const revert = readFileSync(base + '.rollback.sql', 'utf8');
const expectedIds = [
	'ahrefs', 'china_nia', 'competitor_websites', 'google_analytics_4', 'google_keyword_planner',
	'google_search_console', 'google_trends', 'instagram', 'korascale_inquiry_order', 'linkedin',
	'reddit', 'semrush', 'un_tourism', 'youtube',
];

describe('MDH-01 on disposable PostgreSQL', () => {
	let db: PGlite;
	let listMarketingDataSources: typeof import('./sourceRegistry.server').listMarketingDataSources;
	beforeEach(async () => {
		vi.resetModules();
		vi.clearAllMocks();
		vi.stubEnv('MARKETING_REGISTRY_DATABASE_URL', 'postgres://example.invalid/marketing');
		({ listMarketingDataSources } = await import('./sourceRegistry.server'));
	});
	afterEach(() => vi.unstubAllEnvs());
	beforeAll(async () => {
		db = await PGlite.create();
		await db.exec(apply);
		pool.query.mockImplementation((sql: string) => db.query(sql));
	}, 30000);
	afterAll(async () => {
		await db.close();
	});

	it('requires a marketing URL even if a website database is configured', async () => {
		vi.stubEnv('MARKETING_REGISTRY_DATABASE_URL', '');
		vi.stubEnv('POSTGRES_URL', 'postgres://example.invalid/website');
		await expect(listMarketingDataSources()).rejects.toThrow('unconfigured');
		expect(Pool).not.toHaveBeenCalled();
	});

	it('reads all initial definitions with unknown coverage and no collection history', async () => {
		const sources = await listMarketingDataSources();
		expect(Pool).toHaveBeenCalledWith(expect.objectContaining({
			connectionString: 'postgres://example.invalid/marketing',
		}));
		expect(sources.map(source => source.source_id)).toEqual(expectedIds);
		for (const source of sources) {
			expect(source).toMatchObject({
				enabled: false, configuration_status: 'unconfigured', connection_status: 'pending_verification',
				last_verified_at: null, last_attempted_collection: null, last_successful_collection: null,
				error_status: null, supported_markets: null, supported_languages: null, available_metrics: null,
			});
		}
	});

	it('registers manual sources and keeps configured distinct from verified', async () => {
		await db.exec(`
			BEGIN;
			INSERT INTO marketing_hub.data_sources
				(source_id, source_name, description, integration_method, configuration_status)
			VALUES ('manual_test', 'Test', 'Test definition', 'manual_entry', 'configured');
			ALTER TABLE marketing_hub.data_sources ADD COLUMN test_private_column text;
		`);
		try {
			const sources = await listMarketingDataSources();
			const added = sources.find(source => source.source_id === 'manual_test');
			expect(added).toMatchObject({ connection_status: 'pending_verification', source_category: null });
			expect(added).not.toHaveProperty('test_private_column');
		} finally {
			await db.exec('ROLLBACK');
		}
	});

	it.each([
		"integration_method = 'unsupported'",
		"source_category = 'invented_category'",
		"connection_status = 'connected'",
		"configuration_status = 'configured', connection_status = 'connected'",
		"last_successful_collection = now()",
		"official_source_url = 'https://user:password@example.invalid/'",
	])('rejects invalid metadata (%s)', async assignment => {
		await expect(db.exec(`UPDATE marketing_hub.data_sources SET ${assignment} WHERE source_id = 'youtube'`)).rejects.toThrow();
	});

	it('stores record dimensions with unknowns and a constrained business unit', async () => {
		const { rows } = await db.query(`
			SELECT (classification).* FROM (SELECT ROW(NULL, NULL, NULL, NULL, NULL, NULL,
				'korascale_business')::marketing_hub.record_classification AS classification) s
		`);
		expect(rows[0]).toEqual({
			geography: null, language: null, time_period: null, customer_segment: null,
			product: null, channel: null, business_unit: 'korascale_business',
		});
	});

	it('permits a preview reader to select only after grants, and denies mutation', async () => {
		await db.exec('CREATE ROLE test_reader; SET ROLE test_reader');
		await expect(db.query('SELECT source_id FROM marketing_hub.data_sources')).rejects.toThrow(/permission denied/);
		await db.exec(`
			RESET ROLE;
			GRANT USAGE ON SCHEMA marketing_hub TO test_reader;
			GRANT SELECT ON marketing_hub.data_sources TO test_reader;
			SET ROLE test_reader;
		`);
		try {
			expect((await db.query('SELECT source_id FROM marketing_hub.data_sources')).rows.length).toBeGreaterThan(0);
			await expect(db.exec('DELETE FROM marketing_hub.data_sources')).rejects.toThrow(/permission denied/);
		} finally {
			await db.exec('RESET ROLE');
		}
	});

	it('fails safely on reapplication and rolls back only its own objects', async () => {
		await db.exec('CREATE TABLE public.unrelated_test (id int)');
		await expect(db.exec(apply)).rejects.toThrow(/already exists/);
		await db.exec('ROLLBACK');
		expect((await db.query('SELECT source_id FROM marketing_hub.data_sources')).rows.length).toBeGreaterThan(0);
		await db.exec(revert);
		expect((await db.query("SELECT to_regnamespace('marketing_hub') AS schema")).rows[0]).toEqual({ schema: null });
		expect((await db.query("SELECT to_regclass('public.unrelated_test')::text AS name")).rows[0]).toEqual({ name: 'unrelated_test' });
		await db.exec(apply);
		expect((await db.query('SELECT source_id FROM marketing_hub.data_sources')).rows).toHaveLength(14);
	});
});
