import { Suspense } from "react";
import { connection } from "next/server";
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { db } from "@/lib/db";

// Phase 0 (#1): temporary start page that proves the app runs and can reach
// PostgreSQL. It is replaced by the sign-in screen (WF-01) in Phase 1 (#2).

type DbCheck =
  | { ok: true; database: string; version: string }
  | { ok: false; message: string };

async function checkDatabase(): Promise<DbCheck> {
  await connection(); // run at request time, never at build time
  try {
    const rows = await db.$queryRaw<{ database: string; version: string }[]>`
      SELECT current_database() AS database,
             current_setting('server_version') AS version`;
    return { ok: true, database: rows[0].database, version: rows[0].version };
  } catch (error) {
    // Only show the error type, never the connection string.
    const message =
      error instanceof Error ? error.message.split("\n").at(-1)?.trim() : "";
    return { ok: false, message: message || "Unknown error" };
  }
}

async function DatabaseStatus() {
  const result = await checkDatabase();

  if (result.ok) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Database connected</p>
          <p className="text-sm">
            PostgreSQL {result.version} · database{" "}
            <code className="font-mono">{result.database}</code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
      <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">Database not connected</p>
        <p className="text-sm break-words">{result.message}</p>
        <p className="mt-1 text-sm">
          Check <code className="font-mono">DATABASE_URL</code> in your{" "}
          <code className="font-mono">.env</code> file.
        </p>
      </div>
    </div>
  );
}

function DatabaseStatusLoading() {
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-muted p-4 text-muted-foreground">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      <p>Checking database connection…</p>
    </div>
  );
}

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg">
        <div className="mb-8">
          <p className="flex items-center gap-2 text-2xl font-bold text-primary">
            <span
              className="inline-block size-4 rotate-45 bg-primary"
              aria-hidden
            />
            SCHOLA
          </p>
          <p className="mt-1 text-muted-foreground">
            AI-powered learning, built around your courses
          </p>
        </div>

        <section className="rounded-xl border bg-card p-6 shadow-sm">
          <h1 className="text-xl font-semibold">Project skeleton is running</h1>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">
            Phase 0 · Next.js, Tailwind CSS, shadcn/ui and Prisma
          </p>
          <Suspense fallback={<DatabaseStatusLoading />}>
            <DatabaseStatus />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
