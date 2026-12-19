import { Pool, QueryResult, QueryResultRow } from 'pg';

// Neon/Provider 的 pooled 连接串通过 POSTGRES_URL 提供
let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) {
    // 优先使用 NEON_POSTGRES_URL，如果没有则使用 POSTGRES_URL
    const rawConnectionString = process.env.NEON_POSTGRES_URL || process.env.POSTGRES_URL;
    
    if (!rawConnectionString) {
      // 在开发环境中，如果没有数据库连接，返回一个友好的错误而不是抛出异常
      // 这样可以让 API 路由返回明确的错误信息，而不是导致整个模块加载失败
      const error = new Error('Missing POSTGRES_URL or NEON_POSTGRES_URL in environment');
      console.error('[DB]', error.message);
      throw error;
    }

    let connectionString = rawConnectionString;

    try {
      const normalizedUrl = new URL(rawConnectionString);
      if (!normalizedUrl.searchParams.get('sslmode')) {
        normalizedUrl.searchParams.set('sslmode', 'require');
      }
      if (!normalizedUrl.searchParams.get('connect_timeout')) {
        normalizedUrl.searchParams.set('connect_timeout', '30');
      }
      connectionString = normalizedUrl.toString();
      if (normalizedUrl.hostname.endsWith('.neon.tech') && !normalizedUrl.hostname.includes('-pooler')) {
        console.warn({ event: 'db.connection', outcome: 'unpooled' });
      }
    } catch {
      // The driver can also parse connection strings that are not URLs.
      console.warn({ event: 'db.connection', outcome: 'unparsed' });
    }

    // 在无证书的 serverless 环境中关闭严格校验证书
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      // 优化连接池配置
      max: 10, // 最大连接数
      idleTimeoutMillis: 30000, // 空闲连接超时（30秒）
      connectionTimeoutMillis: 10000, // 连接超时（给冷启动留空间）
      query_timeout: 30000, // 查询超时增加到30秒
    });
  }
  
  return pool;
}

// 导出 pool 的 getter，延迟初始化
export { getPool as pool };

export async function query<T extends QueryResultRow = any>(text: string, params?: any[]): Promise<QueryResult<T>> {
  try {
    const dbPool = getPool();
    return await dbPool.query<T>(text, params);
  } catch (error) {
    // Driver messages, SQL and stacks can contain submitted values.
    console.error({ event: 'db.query', outcome: 'failed' });
    throw error;
  }
}

export async function withTransaction<T>(
  fn: (client: import('pg').PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}



