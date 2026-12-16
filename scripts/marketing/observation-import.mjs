import pg from 'pg';

// The service owns the credential and session. Callers only submit one payload.
// PostgreSQL returns the statement result after its implicit transaction completes.
export function createObservationImporter({ host, port, database, user, password, ssl }) {
  if (![host, database, user].every(value => typeof value === 'string' && value.length > 0)) {
    throw new TypeError('Explicit marketing host, database and ingestion login required');
  }
  const connection = { host, port, database, user, password, ssl,
    options: '-c default_transaction_isolation=read\\ committed', statement_timeout: 30000, connectionTimeoutMillis: 5000 };
  return async function acceptObservationImport({ grantId, artifactId, parserVersion, rowsJson }) {
    if (typeof rowsJson !== 'string') throw new TypeError('Expected serialized observation rows');
    const client = new pg.Client(connection);
    try {
      await client.connect();
      const { rows } = await client.query(
        'SELECT marketing_hub.accept_import($1::uuid,$2::uuid,$3::text,$4::jsonb) AS import_id',
        [grantId, artifactId, parserVersion, rowsJson]
      );
      return rows[0].import_id;
    } finally {
      await client.end();
    }
  };
}
