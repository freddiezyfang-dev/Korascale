# Proposed work after MDH-01

Each phase is a separate review. The first decision is what one observation means, how its scope is evidenced and how a correction affects earlier measurements.

| Task | Proposed scope | Review and acceptance |
| --- | --- | --- |
| MDH-02 · Marketing Database | Define a metric dictionary and observation schema in the marketing database. Reference the registry source ID. Specify units, currency, grain, observation period, collection time, provenance, revision semantics and stable import keys. Carry all seven nullable dimensions. Design aggregate-only internal contracts for Leisure and Business. | Review a proposed schema and privacy boundary before preview migration. Test unknown dimensions, multiple units, duplicate loads, corrections and traceability to a source. Demonstrate with isolated test fixtures. |
| MDH-03 · Data Connectors | Start with one authorized Search Console property if access is verified. Otherwise pilot an approved CSV export. Document scopes, license, API limits, supported metrics and time coverage. Add secrets through a secret store, incremental cursors and idempotent ingestion. | Show a real, authorized preview collection with provenance and redacted failures. Demonstrate repeat imports and expired credentials. Review costs before enabling any paid source. |
| MDH-04 · Scheduler and Monitoring | Use verified cadence, latency and enabled state to schedule the approved connector. Record run IDs, attempts and freshness. Define retries, concurrency limits, alert ownership and environment-specific credentials. | Exercise transient failure, overlapping triggers, stale data, disabled sources and recovery in preview. Confirm alerts contain only safe identifiers and error codes. |
| MDH-05 · Data Management UI | Add an authenticated admin catalog with coverage, verification and collection history. Design explicit edits, verification actions, validation and audit history around the established read/write guards. | Confirm admin permissions and same-origin writes, redaction, unknown-state rendering and a full operator review workflow. |

Start MDH-02 with an owner-reviewed specification for one search-performance metric and one aggregate inquiry metric. Agree on period boundaries, deduplication and evidence for assigning a business unit before creating storage.
