import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createObservationImporter } from './observation-import.mjs';
import { startDisposablePostgres } from './disposable-postgres.mjs';

const migration = name => readFile(new URL('../../database/migrations/pending/' + name, import.meta.url), 'utf8');
const rows = async (c, sql, params = []) => (await c.query(sql, params)).rows;
const scalar = async (c, sql, params = []) => Object.values((await rows(c, sql, params))[0])[0];
const hub = 'marketing_hub.';
const measure = (value, other = {}) => ({
  state: 'present', value, quality: 'accepted', completeness: 'complete_for_scope', reason: 'source_report', ...other
});
const absent = (state, reason) => ({ state, reason, quality: 'qualified', completeness: 'unknown' });
const scope = { grouping: ['date'], filters: {}, cadence: 'day', data_state: 'final', aggregation: 'byProperty', search_type: 'web' };
const dimensions = Object.fromEntries(['geography','language','customer_segment','product','channel','business_unit']
  .map(axis => [axis, { state: 'unknown' }]));
const item = (series, measurement, start = '2000-01-01', end = '2000-01-02') => ({
  series_id: series, locator: 1, start, end, measurement
});
// Raw SQL sessions are test instrumentation for observing locks and rollback.
const accept = (client, grantId, artifactId, batch, parserVersion = 'v1') => scalar(client,
  'SELECT marketing_hub.accept_import($1,$2,$3,$4)', [grantId,artifactId,parserVersion,JSON.stringify(batch)]);
const deny = async promise => assert.rejects(promise, { code: '42501' });

// All numerical inputs below exercise boundaries in a throwaway, empty cluster.
test('MDH-02 database acceptance', async t => {
  const cluster = await startDisposablePostgres();
  t.after(() => cluster.close());
  const owner = await cluster.connect();
  const apply = await migration('029_marketing_database.sql');
  const reverse = await migration('029_marketing_database.rollback.sql');
  await owner.query(await migration('028_marketing_data_source_registry.sql'));
  const registrySql = 'SELECT * FROM marketing_hub.data_sources ORDER BY source_id';
  const registry = await rows(owner, registrySql);
  await owner.query('CREATE ROLE registry_login LOGIN; GRANT USAGE ON SCHEMA marketing_hub TO registry_login; GRANT SELECT ON marketing_hub.data_sources TO registry_login');
  const registryReader = await cluster.connect('registry_login');

  await t.test('028 compatibility, transactional apply and reverse, preservation of all 14 source definitions', async () => {
    assert.equal(registry.length, 14);
    assert(registry.every(s => !s.enabled && s.configuration_status === 'unconfigured' && s.connection_status === 'pending_verification'));
    await assert.rejects(owner.query(apply.replace(/COMMIT;\s*$/, 'SELECT 1/0; COMMIT;')), { code: '22012' });
    await owner.query('ROLLBACK');
    assert.equal(await scalar(owner, "SELECT to_regclass('marketing_hub.observations')"), null);
    await owner.query(apply);
    await owner.query('CREATE VIEW public.rollback_guard AS SELECT * FROM marketing_hub.datasets');
    await assert.rejects(owner.query(reverse), { code: '2BP01' });
    await owner.query('ROLLBACK');
    assert.equal(await scalar(owner, 'SELECT count(*) FROM marketing_hub.current_observations'), '0');
    await owner.query('DROP VIEW public.rollback_guard');
    await owner.query(reverse);
    assert.equal(await scalar(owner, "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'mdh02_%'"), '0');
    assert.deepEqual(await rows(registryReader, registrySql), registry);
    await owner.query(apply);
    assert.deepEqual(await rows(registryReader, registrySql), registry);
    assert.equal(await scalar(owner, 'SELECT count(*) FROM marketing_hub.metric_definitions'), '31');
    for (const table of ['artifacts','imports','observations','observation_revisions','observation_receipts','collection_grants'])
      assert.equal(await scalar(owner, 'SELECT count(*) FROM ' + hub + table), '0');
  });

  await owner.query('CREATE ROLE worker LOGIN; CREATE ROLE analyst LOGIN; CREATE ROLE steward LOGIN; GRANT mdh02_ingestion TO worker; GRANT mdh02_analysis TO analyst; GRANT mdh02_steward TO steward');
  const worker = await cluster.connect('worker');
  const other = await cluster.connect('worker');
  const analyst = await cluster.connect('analyst');
  const steward = await cluster.connect('steward');
  const stamp = await scalar(owner, 'SELECT clock_timestamp()::text');
  const dataset = (source, key, report = scope, upstream = 'fixture-property', minimum = null) => scalar(steward,
    `INSERT INTO marketing_hub.datasets(source_id,dataset_key,upstream_id,population,methodology,calendar,
       reporting_zone,report_scope,license_ref,retention_days,minimum_cell)
     VALUES($1,$2,$3,'test population','test methodology','gregorian','America/Los_Angeles',$4,'fixture-license',30,$5) RETURNING dataset_id`,
    [source, key, upstream, report, minimum]);
  const series = (datasetId, metric, dims = dimensions, qualifiers = {}, version = 1) => scalar(steward,
    'INSERT INTO marketing_hub.series(dataset_id,metric_id,version,dimensions,qualifiers) VALUES($1,$2,$3,$4,$5) RETURNING series_id',
    [datasetId, metric, version, dims, qualifiers]);
  const authorize = (did, method = 'official_api', env = 'development', who = 'worker', end = '10 days', license = 'fixture-license') =>
    scalar(steward, `INSERT INTO marketing_hub.collection_grants
      (dataset_id,method,principal,environment,purpose,approval_ref,license_ref,verified_at,valid_from,valid_until)
      VALUES($1,$2,$3,$4,'fixture','fixture',$6,now()-interval '10 days',now()-interval '10 days',now()+$5::interval)
      RETURNING grant_id`, [did,method,who,env,end,license]);
  let edition = 0;
  const artifact = (did, age = 5, { method = 'official_api', restricted = false, approved = false,
    contributors = null, evidence = null } = {}) => {
    const label = 'test-edition-' + (++edition);
    return scalar(steward, `INSERT INTO marketing_hub.artifacts(dataset_id,method,digest,source_ref,edition,vintage,
      collected_at,publication_date,delete_after,approval_ref,restricted,revision_approval,minimum_contributors,evidence_text,passage_locator,original_language,publisher)
      VALUES($1,$2,$3,'fixture-table/row', $4,$5::timestamptz-make_interval(days=>$6),now(),date '2000-02-01',
      now()+interval '1 day','fixture',$7,$8,$9,$10,'p. 1','en','test publisher') RETURNING artifact_id`,
    [did,method,createHash('sha256').update(label).digest('hex'),label,stamp,age,restricted,
      approved ? 'reviewed-test-correction' : null, contributors, evidence]);
  };
  const enable = (source, value = true) => steward.query(`UPDATE marketing_hub.data_sources
    SET enabled=$2, configuration_status='configured', connection_status='connected', last_verified_at=now()
    WHERE source_id=$1`, [source,value]);
  const did = await dataset('google_search_console', 'test-gsc');
  const sid = await series(did, 'gsc.clicks');
  const grant = await authorize(did);
  const first = await artifact(did);
  const zero = item(sid, measure(0));

  await t.test('least privilege and foreign keys', async () => {
    for (const client of [registryReader, analyst, worker])
      await deny(client.query('SELECT * FROM marketing_hub.artifacts'));
    await deny(registryReader.query('SELECT * FROM marketing_hub.current_observations'));
    await deny(worker.query('UPDATE marketing_hub.data_sources SET enabled=true'));
    await deny(worker.query('DELETE FROM marketing_hub.collection_grants'));
    await deny(worker.query('INSERT INTO marketing_hub.collection_grants DEFAULT VALUES'));
    await deny(worker.query('SELECT marketing_hub.check_access($1,$2,false)', [grant,first]));
    await deny(analyst.query('SELECT marketing_hub.accept_import($1,$2,$3,$4)', [grant,first,'v1','[]']));
    await assert.rejects(dataset('unknown_source','bad'), { code: '23503' });
    await assert.rejects(series(did,'trends.relative_interest'), /source-specific/);
    await assert.rejects(series(did,'gsc.clicks',{}), /incorrect dimensions/);
  });

  await t.test('enablement, method, principal, target, license, expiry, revocation and dataset scope', async () => {
    await deny(accept(worker,grant,first,[zero]));
    await enable('google_search_console');
    for (const bad of [
      await authorize(did,'official_api','preview'), await authorize(did,'official_api','development','steward'),
      await authorize(did,'official_api','development','worker','-1 hour'),
      await authorize(did,'official_api','development','worker','1 day','other-license')
    ]) await deny(accept(worker,bad,first,[zero]));
    await assert.rejects(authorize(did,'csv_import'),/registered dataset method/);
    await steward.query("INSERT INTO marketing_hub.source_methods VALUES ('google_search_console','csv_import')");
    const csv = await authorize(did,'csv_import');
    const csvArtifact = await artifact(did,5,{ method:'csv_import' });
    await deny(accept(worker,csv,first,[zero]));
    await steward.query("DELETE FROM marketing_hub.source_methods WHERE source_id='google_search_console' AND method='csv_import'");
    await deny(accept(worker,csv,csvArtifact,[zero]));
    const g = await authorize(did);
    await steward.query('UPDATE marketing_hub.collection_grants SET revoked_at=now() WHERE grant_id=$1',[g]);
    await deny(accept(worker,g,first,[zero]));
    const another = await dataset('google_search_console','another-scope');
    await deny(accept(worker,grant,await artifact(another),[zero]));
    const wrongSeries = await series(another,'gsc.impressions');
    await assert.rejects(accept(worker,grant,first,[item(wrongSeries,measure(1))]), { code:'P0002' });
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.imports'),'0');
  });

  let cutoff;
  await t.test('concurrent identical imports, atomic replay and corroboration', async () => {
    await worker.query('BEGIN');
    const id = await accept(worker,grant,first,[zero]);
    const competing = accept(other,grant,first,[zero]);
    await waitForLock(other);
    await worker.query('COMMIT');
    assert.equal(await competing,id);
    assert.equal(await accept(worker,grant,first,[zero]),id);
    await assert.rejects(accept(worker,grant,first,[item(sid,measure(1))]), /conflicting replay/);
    await accept(worker,grant,await artifact(did,4),[zero]);
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.observations'),'1');
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.observation_revisions'),'1');
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.observation_receipts'),'2');
    cutoff = await scalar(owner,'SELECT clock_timestamp()::text');
  });

  async function waitForLock(client) {
    for (let attempt=0; attempt<100; attempt++) {
      if (await scalar(owner,"SELECT wait_event_type='Lock' FROM pg_stat_activity WHERE pid=$1",[client.processID])) return;
      await delay(10);
    }
    assert.fail('expected second transaction to wait on a database lock');
  }

  await t.test('concurrent revocation at commit rolls back every new row and receipt', async () => {
    const g = await authorize(did);
    const a = await artifact(did,3);
    await worker.query('BEGIN');
    await accept(worker,g,a,[item(sid,measure(1),'2000-01-03','2000-01-04')]);
    await steward.query('BEGIN');
    await steward.query('UPDATE marketing_hub.collection_grants SET revoked_at=now() WHERE grant_id=$1',[g]);
    const rejected = deny(worker.query('COMMIT'));
    await waitForLock(worker);
    await steward.query('COMMIT');
    await rejected;
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.imports WHERE grant_id=$1',[g]),'0');
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.observations'),'1');
  });

  await t.test('grant expiring after admission causes a deferred commit failure', async () => {
    const g = await authorize(did,'official_api','development','worker','2 seconds');
    const a = await artifact(did,1);
    await worker.query('BEGIN');
    await accept(worker,g,a,[item(sid,measure(1),'2000-01-05','2000-01-06')]);
    await owner.query('SELECT pg_sleep(greatest(0,extract(epoch FROM valid_until-clock_timestamp()))::float8 + 0.02) FROM marketing_hub.collection_grants WHERE grant_id=$1',[g]);
    await deny(worker.query('COMMIT'));
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.imports WHERE grant_id=$1',[g]),'0');
  });

  await t.test('append-only corrections, same-vintage conflicts, withdrawal and historical reads', async () => {
    const changed = item(sid,measure(2,{ reason:'provider_correction' }));
    for (const age of [6,4]) await assert.rejects(accept(worker,grant,await artifact(did,age,{approved:true}),[changed]), /reconciliation/);
    await assert.rejects(accept(worker,grant,await artifact(did,3),[changed]), /reconciliation/);
    const correction = await artifact(did,3,{approved:true});
    const peer = await artifact(did,3,{approved:true});
    await worker.query('BEGIN');
    await accept(worker,grant,correction,[changed]);
    const simultaneous = accept(other,grant,peer,[changed]);
    await waitForLock(other);
    await worker.query('COMMIT');
    await simultaneous;
    assert.equal(await scalar(analyst,'SELECT revision_no FROM marketing_hub.current_observations'),2);
    assert.equal(await scalar(analyst,"SELECT (content->>'value')::int FROM marketing_hub.observations_as_of($1)",[cutoff]),0);
    for (const client of [worker,steward,analyst]) {
      await deny(client.query("UPDATE marketing_hub.observation_revisions SET content='{}'"));
      await deny(client.query('DELETE FROM marketing_hub.observation_revisions'));
    }
    const withdrawal = await artifact(did,2,{approved:true});
    const original = await scalar(analyst,"SELECT encode(identity_key,'hex') FROM marketing_hub.current_observations");
    const replacement = {...item(sid,measure(2),'2000-01-02','2000-01-03'),replaces:original};
    await assert.rejects(accept(worker,grant,withdrawal,[replacement]),/withdrawal in the same import/);
    await accept(worker,grant,withdrawal,[item(sid,absent('withdrawn','retraction')),replacement]);
    assert.equal(await scalar(analyst,"SELECT encode(replaces_identity,'hex') FROM marketing_hub.current_observations"),original);
    assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.revision_history'),'4');
    await steward.query('UPDATE marketing_hub.artifacts SET restricted=true WHERE artifact_id=$1',[correction]);
    assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.revision_history'),'3');
    assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.current_observations WHERE replaces_identity IS NULL'),'0');
  });

await t.test('scope states, zero, gaps, measurement basis, precision and analytical rollups', async () => {
    const set = await dataset('google_search_console','test-grains');
    const g = await authorize(set);
    const ids = {};
    for (const state of ['all','unknown','inapplicable'])
      ids[state] = await series(set,'gsc.clicks',{...dimensions,geography:{state}});
    const a = await artifact(set);
    const batch = [item(ids.all,measure(0)), item(ids.unknown,absent('missing','gap')),
      item(ids.inapplicable,absent('suppressed','disclosure')),
      item(ids.all,measure(1),'2000-01-02','2000-01-03')];
    await accept(worker,g,a,batch);
    const actual = await rows(analyst,`SELECT dimensions->'geography'->>'state' AS scope,content,basis,
      published_at,publication_date::text,collected_at<=recorded_at AS ordered FROM marketing_hub.current_observations
      WHERE dataset_id=$1 ORDER BY scope`,[set]);
    assert.equal(actual.length,4);
    assert(actual.every(row=>row.ordered && row.basis==='measured' && row.publication_date==='2000-02-01' && row.published_at===null));
    assert.equal(actual.find(row=>row.scope==='unknown').content.state,'missing');
    assert.equal(actual.find(row=>row.scope==='inapplicable').content.state,'suppressed');
    const sum = (id,window) => scalar(analyst,'SELECT marketing_hub.sum_disjoint_series($1,$2,now())',[id,window]);
    assert.equal(await sum(ids.all,'[2000-01-01,2000-01-03)'),'1');
    await assert.rejects(sum(ids.unknown,'[2000-01-01,2000-01-02)'),/cannot be summed/);
    await assert.rejects(sum(ids.all,'[2000-01-01,2000-01-04)'),/incomplete partition/);
    const ctr = await series(set,'gsc.ctr');
    await assert.rejects(accept(worker,g,await artifact(set),[item(ctr,measure(1.01))]), /outside defined domain/);
    await assert.rejects(accept(worker,g,await artifact(set),[item(ids.all,{...absent('missing','gap'),value:0})]),/absence state/);
    await assert.rejects(accept(worker,g,await artifact(set),[item(ids.all,measure(0.5))]),/outside defined domain/);
    await deny(accept(worker,g,await artifact(set,2,{restricted:true}),batch));
    await steward.query('UPDATE marketing_hub.datasets SET restricted=true WHERE dataset_id=$1',[set]);
    assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.observations_as_of(now()) WHERE dataset_id=$1',[set]),'0');
    const overlap = await dataset('google_search_console','test-overlap',{...scope,cadence:'range'});
    const overlapping = await series(overlap,'gsc.clicks');
    await accept(worker,await authorize(overlap),await artifact(overlap),[
      item(overlapping,measure(1),'2000-01-01','2000-01-04'),item(overlapping,measure(1),'2000-01-03','2000-01-05')]);
    await assert.rejects(sum(overlapping,'[2000-01-01,2000-01-05)'),/cannot be summed/);
  });

  await t.test('Trends normalization, explicit bounds, keyword estimates and classification evidence', async () => {
    const trends = {grouping:['date'],cadence:'day',filters:{},comparison_set:['fixture-term'],geo_assignments:{'fixture-term':'US'},
      window_start:'2000-01-01',window_end:'2000-01-31',category:'all',surface:'web',resolution:'day'};
    await assert.rejects(dataset('google_trends','incomplete',scope),/normalization context/);
    const set = await dataset('google_trends','fixture-chart',trends);
    const s = await series(set,'trends.relative_interest',dimensions,{term_or_topic:'fixture-term'});
    const g = await authorize(set,'public_research');
    await enable('google_trends');
    const a = await artifact(set,2,{method:'public_research'});
    const trendItem = (id,measurement,start='2000-01-01',end='2000-01-02') =>
      ({...item(id,measurement,start,end),bucket_label:start});
    const bounds = {...absent('bounded','low_volume'),upper:1,upper_inclusive:false};
    await assert.rejects(accept(worker,g,a,[trendItem(s,{...bounds,upper_inclusive:null})]),/inclusivity/);
    await assert.rejects(accept(worker,g,a,[trendItem(s,measure(101))]),/outside defined domain/);
    const censored = {...trendItem(s,bounds),reported_value:'<1'};
    const missing = {...trendItem(s,absent('missing','gap'),'2000-01-03','2000-01-04'),reported_value:''};
    await accept(worker,g,a,[censored,trendItem(s,measure(1),'2000-01-02','2000-01-03'),missing]);
    const markers = await rows(analyst,`SELECT content->>'state' AS state,reported_value FROM marketing_hub.current_observations
      WHERE series_id=$1 AND reported_value IS NOT NULL ORDER BY lower(period)`,[s]);
    assert.deepEqual(markers,[{state:'bounded',reported_value:'<1'},{state:'missing',reported_value:''}]);
    assert.equal(await scalar(analyst,'SELECT DISTINCT basis FROM marketing_hub.current_observations WHERE series_id=$1',[s]),'normalized_index');
    await assert.rejects(scalar(analyst,"SELECT marketing_hub.sum_disjoint_series($1,'[2000-01-02,2000-01-03)',now())",[s]),/cannot be summed/);
    const second = await dataset('google_trends','different-window',{...trends,window_end:'2000-03-01'});
    const separate = await series(second,'trends.relative_interest',dimensions,{term_or_topic:'fixture-term'});
    await accept(worker,await authorize(second,'public_research'),await artifact(second,2,{method:'public_research'}),[trendItem(separate,bounds)]);
    assert.equal(await scalar(analyst,'SELECT count(DISTINCT identity_key) FROM marketing_hub.current_observations WHERE series_id IN ($1,$2) AND lower(period)=date \'2000-01-01\'',[s,separate]),'2');
    const keywords = await dataset('google_keyword_planner','test-keywords',{grouping:[],filters:{},cadence:'month'});
    const q = {platform:'test',keyword_group:'test-group',target_language:'en',match_policy:'test'};
    await assert.rejects(series(keywords,'keyword.average_monthly_search_volume',dimensions,q),/qualifiers/);
    const kid = await series(keywords,'keyword.monthly_search_volume',dimensions,q);
    await enable('google_keyword_planner');
    await accept(worker,await authorize(keywords,'csv_import'),await artifact(keywords,2,{method:'csv_import'}),
      [item(kid,measure(1,{completeness:'partial'}),'2000-01-01','2000-02-01')]);
    assert.equal(await scalar(analyst,'SELECT basis FROM marketing_hub.current_observations WHERE series_id=$1',[kid]),'estimated');
    await assert.rejects(series(keywords,'keyword.monthly_search_volume',{...dimensions,business_unit:{state:'member',basis:'inferred',
      value:'korascale_business',evidence_ref:'test'}},q),/missing evidence/);
    await steward.query("INSERT INTO marketing_hub.series_classifications VALUES ($1,'search_intent','v1','test','test-rule',0.5,'pending')",[kid]);
  });


  await t.test('service owns autocommit and current authorization on replay', async () => {
    const submit = createObservationImporter({host:cluster.socketDirectory, database:'postgres', user:'worker', port:5432});
    const g = await authorize(did);
    const a = await artifact(did);
    const payload = {grantId:g, artifactId:a, parserVersion:'v1', rowsJson:JSON.stringify([item(sid,measure(0),'2002-01-01','2002-01-02')])};

    // An unrelated session's transaction settings cannot change this service call.
    await worker.query('BEGIN');
    await worker.query('SET CONSTRAINTS ALL IMMEDIATE');
    const id = await submit(payload);
    await worker.query('ROLLBACK');
    assert.equal(await submit(payload),id);
    for (const isolation of ['REPEATABLE READ','SERIALIZABLE']) {
      await worker.query('BEGIN ISOLATION LEVEL '+isolation);
      await assert.rejects(accept(worker,g,a,[zero]),/read committed isolation/);
      await worker.query('ROLLBACK');
    }
    // Hold the existing identity while a fresh service connection admits another
    // receipt. Revoke its grant before releasing that identity to the writer.
    const newGrant = await authorize(did);
    const newArtifact = await artifact(did);
    await owner.query('BEGIN');
    const key = await scalar(owner,'SELECT identity_key FROM marketing_hub.observation_receipts WHERE import_id=$1',[id]);
    await owner.query('SELECT 1 FROM marketing_hub.observations WHERE identity_key=$1 FOR UPDATE',[key]);
    const rejected = deny(submit({...payload,grantId:newGrant,artifactId:newArtifact}));
    try {
      let blocked = false;
      for (let attempt=0; attempt<200 && !blocked; attempt++) {
        blocked = await scalar(steward,'SELECT EXISTS(SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)))',[owner.processID]);
        if (!blocked) await delay(10);
      }
      assert(blocked,'service must reach the identity lock');
      await steward.query('UPDATE marketing_hub.collection_grants SET revoked_at=now() WHERE grant_id=$1',[newGrant]);
    } finally {
      await owner.query('ROLLBACK');
    }
    await rejected;
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.imports WHERE grant_id=$1',[newGrant]),'0');
    await enable('google_search_console',false);
    await deny(submit(payload));
    await enable('google_search_console');
    await steward.query('UPDATE marketing_hub.artifacts SET restricted=true WHERE artifact_id=$1',[a]);
    await deny(submit(payload));
    await steward.query('UPDATE marketing_hub.artifacts SET restricted=false WHERE artifact_id=$1',[a]);
    await steward.query('UPDATE marketing_hub.collection_grants SET revoked_at=now() WHERE grant_id=$1',[g]);
    await deny(submit(payload));
    assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.imports WHERE grant_id=$1',[g]),'1');
  });

  await t.test('early constraint evaluation is distinct from transaction completion', async () => {
    // A harmless temporary audit records when a deferred trigger actually ran.
    await owner.query(`CREATE TEMP TABLE timing_probe(id int);
      CREATE TEMP TABLE timing_events(at_time timestamptz);
      CREATE FUNCTION pg_temp.note_check() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN INSERT INTO timing_events VALUES(clock_timestamp()); RETURN NULL; END $$;
      CREATE CONSTRAINT TRIGGER probe AFTER INSERT ON timing_probe DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION pg_temp.note_check()`);
    await owner.query('BEGIN');
    await owner.query('INSERT INTO timing_probe VALUES(1)');
    assert.equal(await scalar(owner,'SELECT count(*) FROM timing_events'),'0');
    await owner.query('SET CONSTRAINTS ALL IMMEDIATE');
    assert.equal(await scalar(owner,'SELECT count(*) FROM timing_events'),'1');
    const deadline = await scalar(owner,"SELECT (clock_timestamp()+interval '40 milliseconds')::text");
    await owner.query('SELECT pg_sleep(0.05)');
    await owner.query('COMMIT');
    const timing = await rows(owner,'SELECT at_time < $1::timestamptz AS before_deadline, clock_timestamp() > $1::timestamptz AS after_deadline FROM timing_events',[deadline]);
    assert.deepEqual(timing,[{before_deadline:true,after_deadline:true}]);
  });

  await t.test('policy changes and artifact expiry during an in-flight import', async () => {
    for (const change of ['source','restriction','expiry']) {
      const a = await artifact(did);
      const g = await authorize(did);
      if (change==='expiry') await owner.query("UPDATE marketing_hub.artifacts SET delete_after=clock_timestamp()+interval '1 second' WHERE artifact_id=$1",[a]);
      await worker.query('BEGIN');
      await accept(worker,g,a,[item(sid,measure(1),'2004-01-01','2004-01-02')]);
      if (change==='source') await enable('google_search_console',false);
      if (change==='restriction') await steward.query('UPDATE marketing_hub.artifacts SET restricted=true WHERE artifact_id=$1',[a]);
      if (change==='expiry') await owner.query('SELECT pg_sleep(greatest(0,extract(epoch FROM delete_after-clock_timestamp()))::float8 + 0.01) FROM marketing_hub.artifacts WHERE artifact_id=$1',[a]);
      await deny(worker.query('COMMIT'));
      assert.equal(await scalar(owner,'SELECT count(*) FROM marketing_hub.imports WHERE artifact_id=$1',[a]),'0');
      if (change==='source') await enable('google_search_console');
    }
  });

  await t.test('provider calendars, partial edges, lineage, resampling and normalization identity', async () => {
    const chart = {cadence:'week',resolution:'week',week_start_dow:0,window_start:'2024-02-01',window_end:'2024-02-13',
      category:'all',surface:'web',grouping:['date'],filters:{},comparison_set:['fixture'],geo_assignments:{fixture:'US'}};
    const ctx = async (key,report) => {
      const set = await dataset('google_trends',key,report);
      const seriesId = await series(set,'trends.relative_interest',dimensions,{term_or_topic:'fixture'});
      return {set, seriesId, grantId:await authorize(set,'public_research')};
    };
    const ctxWeek = await ctx('sunday-anchored',chart);
    const a = await artifact(ctxWeek.set,5,{method:'public_research'});
    const make = (start,end,partial=false) => ({...item(ctxWeek.seriesId,measure(0,partial?
      {completeness:'partial',quality:'qualified'}:{}),start,end),bucket_label:start,reported_value:'0.0'});
    const submit = batch=>accept(worker,ctxWeek.grantId,a,batch);
    for (const [start,end] of [['2024-02-04','2024-02-10'],['2024-02-05','2024-02-12'],
      ['2024-01-28','2024-02-04'],['2024-02-11','2024-02-18'],['2024-02-18','2024-02-25'],['2024-02-30','2024-03-01']])
      await assert.rejects(submit([make(start,end)]),/source bucket|out of range/);
    const firstRow = make('2024-02-01','2024-02-04',true);
    const middle = make('2024-02-04','2024-02-11');
    const last = make('2024-02-11','2024-02-14',true);
    await assert.rejects(submit([make('2024-02-01','2024-02-04')]),/partial coverage/);
    await assert.rejects(submit([middle,{...middle,locator:2}]),{code:'23505'});
    await assert.rejects(submit([middle,make('2024-02-05','2024-02-11')]),/source bucket/);
    const imported = await submit([firstRow,middle,last]);
    assert.equal(await submit([last,middle,firstRow]),imported);
    const history = await rows(analyst,`SELECT * FROM marketing_hub.revision_history WHERE series_id=$1 ORDER BY lower(period)`,[ctxWeek.seriesId]);
    assert.equal(history.length,3);
    const h = history[0];
    assert.equal(h.source_id,'google_trends'); assert.equal(h.dataset_id,ctxWeek.set);
    assert.equal(h.version,1); assert.equal(h.metric_id,'trends.relative_interest');
    assert.equal(h.import_id,imported); assert.equal(h.artifact_id,a); assert.equal(h.grant_id,ctxWeek.grantId);
    assert.equal(h.row_locator,1); assert.equal(h.revision_no,1); assert.equal(h.bucket_label,firstRow.bucket_label);
    assert.equal(h.reported_value,'0.0'); assert.equal(h.content.value,0);
    assert.equal(h.artifact_digest, await scalar(owner,'SELECT digest FROM marketing_hub.artifacts WHERE artifact_id=$1',[a]));
    await accept(worker,ctxWeek.grantId,await artifact(ctxWeek.set,4,{method:'public_research'}),[{...middle,bucket_label:'Week 2',reported_value:'0'}]);
    assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.revision_history WHERE series_id=$1',[ctxWeek.seriesId]),'3');
    const resample = {...middle,reported_value:'1',measurement:measure(1,{quality:'qualified'})};
    await assert.rejects(accept(worker,ctxWeek.grantId,await artifact(ctxWeek.set,3,{method:'public_research'}),[resample]),/reconciliation/);
    const reviewed = await artifact(ctxWeek.set,3,{method:'public_research',approved:true});
    await assert.rejects(accept(worker,ctxWeek.grantId,reviewed,[{...resample,measurement:measure(1)}]),/qualification/);
    await accept(worker,ctxWeek.grantId,reviewed,[resample]);
    const comp = await ctx('comparison-change',{...chart,comparison_set:['fixture','other'],geo_assignments:{fixture:'US',other:'US'}});
    await accept(worker,comp.grantId,await artifact(comp.set,3,{method:'public_research'}),[{...middle,series_id:comp.seriesId}]);
    assert.equal(await scalar(analyst,"SELECT count(DISTINCT identity_key) FROM marketing_hub.current_observations WHERE series_id IN ($1,$2) AND lower(period)='2024-02-04'",[ctxWeek.seriesId,comp.seriesId]),'2');

    const {week_start_dow,...monthChart} = chart;
    assert.equal(week_start_dow,0);
    const monthly = await ctx('leap-month',{...monthChart,cadence:'month',resolution:'month',window_start:'2024-01-20',window_end:'2024-03-05'});
    const monthRow = (start,end,partial) => ({...make(start,end,partial),series_id:monthly.seriesId});
    const monthFile = await artifact(monthly.set,3,{method:'public_research'});
    await assert.rejects(accept(worker,monthly.grantId,monthFile,[monthRow('2024-02-01','2024-02-29')]),/source bucket/);
    await accept(worker,monthly.grantId,monthFile,[monthRow('2024-01-20','2024-02-01',true),
      monthRow('2024-02-01','2024-03-01'),monthRow('2024-03-01','2024-03-06',true)]);
    await assert.rejects(dataset('google_trends','unknown-anchor',{...chart,week_start_dow:null}),/normalization context/);
  });


  await t.test('current rights filter every analyst read path, including classification evidence', async () => {
    for (const policy of ['restrict','expire']) {
      const d = await dataset('google_search_console','rights-'+policy);
      const g = await authorize(d);
      const dims = {...dimensions,channel:{state:'member',value:'organic',basis:'observed',evidence_ref:'edition one'}};
      const s = await series(d,'gsc.clicks',dims);
      await assert.rejects(series(d,'gsc.clicks',{...dims,channel:{...dims.channel,evidence_ref:'edition two'}}),{code:'23505'});
      const prior = await artifact(d,4);
      const current = await artifact(d,2,{approved:true});
      const initial = item(s,measure(1));
      await accept(worker,g,prior,[initial]);
      await accept(worker,g,current,[item(s,measure(2,{reason:'provider_correction'}))]);
      await steward.query(`INSERT INTO marketing_hub.series_classifications
        (series_id,kind,rule_version,classification,evidence_ref,confidence,review_status,evidence_artifact_id)
        VALUES($1,'business_relevance','v1','fixture','fixture',1,'approved',$2)`,[s,current]);
      const historyCount = () => scalar(analyst,'SELECT count(*) FROM marketing_hub.revision_history WHERE series_id=$1',[s]);
      const classifyCount = () => scalar(analyst,'SELECT count(*) FROM marketing_hub.approved_classifications WHERE series_id=$1',[s]);
      const sum = () => scalar(analyst,"SELECT marketing_hub.sum_disjoint_series($1,'[2000-01-01,2000-01-02)',now())",[s]);
      assert.equal(await classifyCount(),'1'); assert.equal(await historyCount(),'2'); assert.equal(await sum(),'2');
      await analyst.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      assert.equal(await historyCount(),'0');
      if (policy==='restrict') await steward.query('UPDATE marketing_hub.artifacts SET restricted=true WHERE artifact_id=$1',[current]);
      else await owner.query('UPDATE marketing_hub.artifacts SET delete_after=clock_timestamp() WHERE artifact_id=$1',[current]);
      assert.equal(await historyCount(),'0');
      assert.equal(await classifyCount(),'0');
      await analyst.query('COMMIT');
      assert.equal(await historyCount(),'1');
      assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.current_observations WHERE series_id=$1',[s]),'0');
      assert.equal(await scalar(analyst,'SELECT count(*) FROM marketing_hub.observations_as_of(now()) WHERE series_id=$1',[s]),'0');
      assert.equal(await classifyCount(),'0'); await assert.rejects(sum(),/incomplete partition/);
      await deny(accept(worker,g,current,[item(s,measure(2,{reason:'provider_correction'}))]));
      // A separate visible bucket cannot release a classification whose own evidence is hidden.
      await accept(worker,g,await artifact(d),[item(s,measure(1),'2000-01-02','2000-01-03')]);
      assert.equal(await classifyCount(),'0');
    }
  });

  await t.test('GSC detailed groupings and distinct GA4 attribution scopes', async () => {
    for (const axes of [['date'],['country'],['query'],['page'],['device'],['page','query'],['country','query']]) {
      const set = await dataset('google_search_console','group-'+axes.join('-'),{...scope,grouping:axes});
      const dims = {...dimensions,...Object.fromEntries(axes.filter(a=>a!=='date').map(a=>[a,{state:'all'}]))};
      await series(set,'gsc.impressions',dims);
      if (axes.includes('query')) await assert.rejects(series(set,'gsc.impressions',dimensions),/dimensions/);
    }
    const gaScope = {grouping:['country','landingPage','sessionCampaignName','sessionMedium','sessionSource'],
      cadence:'day',filters:{streamId:'123'},stream_id:'123',platform:'web',attribution_scope:'session'};
    await assert.rejects(dataset('google_analytics_4','bad-property',gaScope,'G-test'),/GA4/);
    for (const [attribution,axes] of [['session',gaScope.grouping],['first_user',['firstUserMedium','firstUserSource']],['event',['campaignName','eventName']]]) {
      const set = await dataset('google_analytics_4',attribution,{...gaScope,attribution_scope:attribution,grouping:axes},'456');
      if (attribution === 'session') {
        await assert.rejects(series(set,'ga4.sessions'),/verified metric/);
        await steward.query(`INSERT INTO marketing_hub.metric_definitions SELECT metric_id,2,source_id,'verified',definition,unit,
          basis,domain_kind,minimum,maximum,rollup,'test-only-review' FROM marketing_hub.metric_definitions WHERE metric_id='ga4.sessions'`);
        await enable('google_analytics_4');
      }
      const dims = {...dimensions,...Object.fromEntries(axes.map(a=>[a,{state:'unknown'}]))};
      const metricSeries = await series(set,'ga4.sessions',dims,{},2);
      await accept(worker,await authorize(set),await artifact(set),[item(metricSeries,measure(0))]);
    }
    const distinct = await rows(owner,`SELECT metric_id FROM marketing_hub.metric_definitions WHERE metric_id IN
      ('ga4.sessions','ga4.active_users','ga4.web_page_views','ga4.event_count','ga4.key_events','gsc.clicks','inquiry.accepted_count','inquiry.qualified_count','order.confirmed_count')`);
    assert.equal(new Set(distinct.map(row=>row.metric_id)).size,9);
    assert.equal(await scalar(analyst,"SELECT count(DISTINCT identity_key) FROM marketing_hub.current_observations WHERE source_id='google_analytics_4'"),'3');
  });

  await t.test('approved internal aggregate releases, evidence-only findings and privacy boundary', async () => {
    const base = {cadence:'day',grouping:['date'],filters:{},aggregate_only:true,disclosure_policy:'test-policy'};
    await assert.rejects(dataset('korascale_inquiry_order','bad-axis',{...base,grouping:['customer_id']},'test',5),/aggregate dimensions/);
    const set = await dataset('korascale_inquiry_order','aggregate',base,'test',5);
    await assert.rejects(series(set,'inquiry.accepted_count'),/verified metric/);
    const verifyVersion = (metric,source) => steward.query(`INSERT INTO marketing_hub.metric_definitions
      SELECT metric_id,2,$2,'verified',definition,unit,basis,domain_kind,minimum,maximum,rollup,'test-only-review'
      FROM marketing_hub.metric_definitions WHERE metric_id=$1 AND version=1`,[metric,source]);
    await verifyVersion('market.inbound_tourism_expenditure','un_tourism');
    const market = await dataset('un_tourism','money',{cadence:'day',grouping:['date'],filters:{}});
    const currency = {currency:'USD',amount_basis:'nominal',gross_net_basis:'gross',valuation_period:'observation',
      conversion:'converted',source_currency:'EUR',conversion_date:'2000-01-01',conversion_rate:'1.000000001',conversion_ref:'test'};
    await assert.rejects(series(market,'market.inbound_tourism_expenditure',dimensions,{currency:'USD'},2),/conversion provenance/);
    await assert.rejects(series(market,'market.inbound_tourism_expenditure',dimensions,{...currency,conversion_rate:'0'},2),/invalid monetary/);
    await series(market,'market.inbound_tourism_expenditure',dimensions,currency,2);
    await verifyVersion('inquiry.accepted_count','korascale_inquiry_order');
    const s = await series(set,'inquiry.accepted_count',dimensions,{},2);
    const g = await authorize(set,'internal_database');
    await enable('korascale_inquiry_order');
    const internal = {method:'internal_database'};
    await assert.rejects(artifact(set,2,{...internal,evidence:'unapproved text'}),/privacy/);
    const small = await artifact(set,2,{...internal,contributors:2});
    await assert.rejects(accept(worker,g,small,[item(s,measure(8))]),/disclosure threshold/);
    await accept(worker,g,small,[item(s,absent('suppressed','disclosure'))]);
    const allowed = await artifact(set,1,{...internal,contributors:5,approved:true});
    await assert.rejects(accept(worker,g,allowed,[{...item(s,measure(5)),customer_id:'forbidden'}]),/invalid import row/);
    await assert.rejects(accept(worker,g,allowed,[item(s,measure(5,{message:'forbidden'}))]),/invalid measurement/);
    await accept(worker,g,allowed,[item(s,measure(5,{reason:'provider_correction'}))]);
    await verifyVersion('research.documented_finding','un_tourism');
    const evidenceSet = await dataset('un_tourism','test-report',{cadence:'unknown',grouping:[],filters:{}});
    await assert.rejects(series(evidenceSet,'research.documented_finding',dimensions,{},2),/assertion key/);
    const finding = await series(evidenceSet,'research.documented_finding',dimensions,{evidence_key:'test'},2);
    await enable('un_tourism');
    const report = await artifact(evidenceSet,2,{method:'public_research',evidence:'Test-only passage for the acceptance suite.'});
    await accept(worker,await authorize(evidenceSet,'public_research'),report,[{series_id:finding,locator:1,
      measurement:{state:'present',reason:'source_report',quality:'accepted',completeness:'unknown'}}]);
    assert.equal(await scalar(analyst,'SELECT period FROM marketing_hub.current_observations WHERE series_id=$1',[finding]),null);
  });
});
