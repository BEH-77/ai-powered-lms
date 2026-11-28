import { createServer } from "node:http";
import { randomBytes, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { hash } from "bcryptjs";
import pg from "pg";
import next from "next";

// The HTTP app and fixtures share one real PostgreSQL connection in this test
// process. Application commits release savepoints; closing the test connection
// always rolls back the outer transaction, including on an interrupted run.
export async function startRollbackServer() {
  const settings = parse(readFileSync(".env"));
  const pool = new pg.Pool({
    host: settings.PGHOST, port: Number(settings.PGPORT || 5432), database: settings.PGDATABASE,
    user: settings.PGUSER, password: () => settings.PGPASSWORD ?? "",
    connectionTimeoutMillis: 5000,
  });
  const raw = await pool.connect();
  const originalConnect = pg.Pool.prototype.connect;
  const originalQuery = pg.Pool.prototype.query;
  let pending = Promise.resolve();
  let offline = false;
  const run = (sql, values) => {
    const result = pending.then(() => {
      if (offline) throw Object.assign(new Error("QA database unavailable"), { code: "ECONNREFUSED" });
      return raw.query(sql, values);
    });
    pending = result.then(() => undefined, () => undefined);
    return result;
  };
  const server = createServer();
  let app;
  try {
    const { rows: [db] } = await raw.query("SELECT current_database() AS name");
    if (db.name !== "lms") throw new Error("The browser suite requires the existing lms database.");
    await raw.query("BEGIN");
    await raw.query("SET LOCAL lock_timeout = '5s'");
    const prefix = randomBytes(4).toString("hex");
    const nextId = -randomInt(100_000_000, 900_000_000);
    const addPerson = async (index, role, active = true) => {
      const id = nextId - index;
      const username = `browser_${prefix}_${index}`;
      const password = randomBytes(18).toString("hex");
      const studentNumber = `Q${prefix}${index}`;
      await run("INSERT INTO login (login_id,email,username,password_hash,is_active) VALUES ($1,$2,$3,$4,$5)",
        [id, `${username}@example.test`, username, await hash(password, 4), Number(active)]);
      await run(`INSERT INTO person (per_id,login_id,per_fname,per_lname,name_origin,date_of_birth,phone)
        VALUES ($1,$1,$2,'Browser Fixture','International','2000-01-01',$3)`,
      [id, role, `+${String(-id).padStart(12, "0")}`]);
      if (role === "Instructor") {
        await run("INSERT INTO teacher (per_id,department,hire_date) VALUES ($1,'QA','2024-01-01')", [id]);
      } else {
        await run("INSERT INTO student (per_id,student_number) VALUES ($1,$2)", [id, studentNumber]);
      }
      return { id, username, password, studentNumber };
    };
    const teacher = await addPerson(0, "Instructor");
    const outsider = await addPerson(1, "Instructor");
    const student = await addPerson(2, "Student");
    const peer = await addPerson(3, "Student");
    const inactive = await addPerson(4, "Student", false);

    // pg is an external package in Next.js. Every app client in this process
    // is routed through this outer transaction, including Auth.js reads.
    pg.Pool.prototype.query = run;
    pg.Pool.prototype.connect = async () => ({
      async query(sql, values) {
        if (sql === "BEGIN") return run("SAVEPOINT schola_browser_action");
        if (sql === "COMMIT") return run("RELEASE SAVEPOINT schola_browser_action");
        if (sql === "ROLLBACK") {
          await run("ROLLBACK TO SAVEPOINT schola_browser_action");
          return run("RELEASE SAVEPOINT schola_browser_action");
        }
        return run(sql, values);
      },
      release() {},
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const origin = `http://127.0.0.1:${port}`;
    const secret = randomBytes(32).toString("base64url");
    Object.assign(process.env, { AUTH_URL: origin, AUTH_SECRET: secret, AI_MODE: "mock", SCHOLA_DEMO_LOGIN: "0" });
    app = next({ dev: false, hostname: "127.0.0.1", port });
    await app.prepare();
    const handle = app.getRequestHandler();
    server.on("request", handle);
    return {
      origin, secret, teacher, outsider, student, peer, inactive, setOffline(value) { offline = value; }, code: `BQ${prefix.toUpperCase()}`, run,
      async close() {
        server.closeAllConnections();
        server.close();
        try {
          await app.close();
        } finally {
          pg.Pool.prototype.connect = originalConnect;
          pg.Pool.prototype.query = originalQuery;
          await pending;
          try {
            await raw.query("ROLLBACK");
          } finally {
            raw.release();
            await pool.end();
          }
        }
      },
    };
  } catch (error) {
    server.close();
    pg.Pool.prototype.connect = originalConnect;
    pg.Pool.prototype.query = originalQuery;
    try {
      await raw.query("ROLLBACK");
    } finally {
      raw.release();
      await pool.end();
    }
    throw error;
  }
}
