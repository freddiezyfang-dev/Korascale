/**
 * Submit validated rows using the caller's dedicated marketing ingestion client.
 * Pass JSON text so source decimals do not have to round-trip through JS Number.
 * A single autocommit statement is atomic. Inside a caller-managed transaction,
 * success is provisional until the caller's COMMIT (which can reject the grant).
 */
export async function acceptObservationImport(client, { grantId, artifactId, parserVersion, rowsJson }) {
  if (typeof rowsJson !== 'string') throw new TypeError('Expected the serialized observation rows');
  const { rows } = await client.query(
    'SELECT marketing_hub.accept_import($1::uuid,$2::uuid,$3::text,$4::jsonb) AS import_id',
    [grantId, artifactId, parserVersion, rowsJson]
  );
  return rows[0].import_id;
}
