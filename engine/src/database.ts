import pg from "pg";

type Tx = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };

/**
 * Give the reference `db` module (reference/tilwa/src/server/db.ts) this process's pool. Its own
 * driver always demands verified TLS (Neon); the engine connects with ENGINE_DATABASE_URL as the
 * `notch_engine` role, whose TLS settings come from the URL. The reference reads the driver from
 * `globalThis.__tilwaDriver` and creates its own only when none is set.
 */
export function installDatabase(url: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  const run = (client: pg.Pool | pg.PoolClient): Tx => ({
    query: async <T>(sql: string, params: unknown[] = []) => ({ rows: (await client.query(sql, params)).rows as T[] }),
  });
  const driver = {
    ...run(pool),
    async transaction<T>(fn: (tx: Tx) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(run(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
  (globalThis as { __tilwaDriver?: Promise<unknown> }).__tilwaDriver = Promise.resolve(driver);
  return pool;
}
