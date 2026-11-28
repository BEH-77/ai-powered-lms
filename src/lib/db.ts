import "server-only";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

const globalDatabase = globalThis as typeof globalThis & { scholaPool?: Pool };

function createPool() {
  // A developer's shell can already have PGDATABASE set by psql tooling.
  // Use this project's .env for PostgreSQL when present.
  let local: Record<string, string> = {};
  try {
    local = parse(readFileSync(".env"));
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  const setting = (name: string) => local[name] ?? process.env[name];
  const port = setting("PGPORT");
  const password = setting("PGPASSWORD");
  const pool = new Pool({
    host: setting("PGHOST"),
    port: port ? Number(port) : undefined,
    database: setting("PGDATABASE"),
    user: setting("PGUSER"),
    password: password === undefined ? undefined : () => password,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    application_name: "schola",
    options: "-c search_path=public,pg_catalog",
  });
  pool.on("error", () => console.error("Schola lost an idle PostgreSQL connection."));
  return pool;
}

export const pool = globalDatabase.scholaPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalDatabase.scholaPool = pool;

const testClient = new AsyncLocalStorage<{ client: PoolClient; pending: Promise<unknown> }>();

export function query<Row extends QueryResultRow>(
  sql: string,
  values: readonly unknown[] = [],
  client?: PoolClient | null,
) {
  if (client) return client.query<Row>(sql, [...values]);
  const fixture = testClient.getStore();
  if (!fixture) return pool.query<Row>(sql, [...values]);
  const result = fixture.pending.then(() => fixture.client.query<Row>(sql, [...values]));
  fixture.pending = result.catch(() => undefined);
  return result;
}

export async function transaction<Result>(work: (client: PoolClient) => Promise<Result>) {
  const existing = testClient.getStore()?.client;
  const client = existing ?? await pool.connect();
  let discardClient = false;
  try {
    await client.query(existing ? "SAVEPOINT schola_work" : "BEGIN");
    // Serialize Schola writers across processes and coordinate ID allocation,
    // capacity checks, question composition, handing in, grading, and hints.
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [1935897199, 1818321779]);
    const result = await work(client);
    await client.query(existing ? "RELEASE SAVEPOINT schola_work" : "COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query(existing ? "ROLLBACK TO SAVEPOINT schola_work" : "ROLLBACK");
      if (existing) await client.query("RELEASE SAVEPOINT schola_work");
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    if (!existing) client.release(discardClient);
  }
}

/** Run real application repository calls in an integration test and roll them all back. */
export async function rollbackFixture<Result>(work: () => Promise<Result>) {
  if (!process.env.NODE_TEST_CONTEXT) throw new Error("Test fixture requires the Node test runner.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    return await testClient.run({ client, pending: Promise.resolve() }, work);
  } finally {
    try {
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }
}
