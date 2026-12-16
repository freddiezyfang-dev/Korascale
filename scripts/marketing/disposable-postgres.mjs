import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import pg from 'pg';

// Always initialize a new cluster. No database URL, hosted server or existing
// data directory is accepted. The private Unix socket supports multiple sessions.
export async function startDisposablePostgres() {
  const dir = await mkdtemp(join(tmpdir(), 'mdh02-'));
  const data = join(dir, 'data');
  const run = (name, args) => execFileSync(process.env.PG_BIN ? join(process.env.PG_BIN, name) : name,
    args, { encoding: 'utf8', env: { PATH: process.env.PATH, LC_ALL: 'C' } });
  const clients = new Set();
  let started = false;
  async function close() {
    try {
      await Promise.all([...clients].map(client => client.end()));
      if (started) run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  try {
    run('initdb', ['-D', data, '-U', 'db_owner', '-A', 'trust', '--encoding=UTF8', '--no-locale']);
    // The socket lives inside mkdtemp's 0700 directory. TCP is disabled.
    if (!/^[\w/.-]+$/.test(dir)) throw new Error('A simple absolute temporary path is required');
    run('pg_ctl', ['-D', data, '-l', join(dir, 'postgres.log'), '-w', 'start',
      '-o', "-c listen_addresses='' -c unix_socket_directories=" + dir]);
    started = true;
    return {
      socketDirectory: dir,
      async connect(user = 'db_owner') {
        const client = new pg.Client({ host: dir, port: 5432, user, database: 'postgres', ssl: false,
          statement_timeout: 15000, connectionTimeoutMillis: 5000 });
        await client.connect();
        clients.add(client);
        return client;
      },
      close
    };
  } catch (error) {
    await close();
    throw error;
  }
}
