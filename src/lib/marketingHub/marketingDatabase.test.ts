import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

it('installs and reverses the pending hub on top of an intact source registry', async () => {
  const db = await PGlite.create();
  const migrate = async (filename: string) =>
    db.exec(await readFile(resolve('database/migrations/pending', filename), 'utf8'));
  const registry = () => db.query('SELECT * FROM marketing_hub.data_sources ORDER BY source_id');
  try {
    await migrate('028_marketing_data_source_registry.sql');
    const original = (await registry()).rows;
    expect(original).toHaveLength(14);
    await migrate('029_marketing_database.sql');
    expect((await registry()).rows).toEqual(original);
    expect((await db.query('SELECT count(*)::int AS n FROM marketing_hub.current_observations')).rows)
      .toEqual([{ n: 0 }]);
    expect((await db.query('SELECT status,count(*)::int AS n FROM marketing_hub.metric_definitions GROUP BY status ORDER BY status')).rows)
      .toEqual([{ status: 'owner_pending', n: 7 }, { status: 'proposed', n: 17 }, { status: 'verified', n: 7 }]);
    await migrate('029_marketing_database.rollback.sql');
    expect((await registry()).rows).toEqual(original);
  } finally {
    await db.close();
  }
}, 30_000);
