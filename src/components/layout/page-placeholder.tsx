import { Suspense } from "react";
import { getCurrentUser } from "@/lib/authz";

/** Temporary dashboard body until the real home pages are built. */
export function PagePlaceholder({
  subtitle,
  comingIn,
}: {
  subtitle: string;
  comingIn: string;
}) {
  return (
    <>
      {/* The name comes from the session, so it streams in on its own. */}
      <Suspense
        fallback={<div className="h-9 w-64 animate-pulse rounded-md bg-muted" />}
      >
        <Greeting />
      </Suspense>
      <p className="mt-1 text-muted-foreground">{subtitle}</p>

      <div className="mt-8 rounded-xl border border-dashed bg-card p-8 text-center text-muted-foreground">
        <p className="font-medium text-foreground">Nothing here yet</p>
        <p className="mt-1 text-sm">{comingIn}</p>
      </div>
    </>
  );
}

async function Greeting() {
  const user = await getCurrentUser();
  const firstName = user?.name.replace(/^Dr\.\s+/, "").split(" ")[0];
  return (
    <h1 className="text-3xl font-bold tracking-tight">Welcome, {firstName}</h1>
  );
}
