import { Suspense, type ReactNode } from "react";
import { AccessNotice } from "@/components/layout/access-notice";
import { ShellFrame } from "@/components/layout/shell-frame";
import { requireRole } from "@/lib/authz";
import { ROLE_LABEL, type Role } from "@/lib/roles";

/**
 * Layout for all signed-in pages of one role. The frame (sidebar, top bar)
 * renders immediately; everything that depends on the session streams in
 * behind <Suspense>, as Next.js Cache Components requires.
 */
export function AppShell({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <ShellFrame
      role={role}
      userSlot={
        <Suspense fallback={<UserBadgeSkeleton />}>
          <UserBadge role={role} />
        </Suspense>
      }
      notice={
        <Suspense fallback={null}>
          <AccessNotice />
        </Suspense>
      }
    >
      <Suspense fallback={<ContentSkeleton />}>
        <RoleGate role={role}>{children}</RoleGate>
      </Suspense>
    </ShellFrame>
  );
}

/** Renders the page only for a signed-in user with this role (checked in the database). */
async function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  await requireRole(role);
  return children;
}

async function UserBadge({ role }: { role: Role }) {
  const user = await requireRole(role);
  return (
    <div className="flex min-w-0 items-center gap-2.5 text-sm">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-full bg-ornament-soft font-heading text-sm text-ornament-ink ring-1 ring-ornament/40"
      >
        {initials(user.name)}
      </span>
      <div className="min-w-0 leading-tight">
        <p className="max-w-[7rem] truncate font-semibold sm:max-w-40">{user.name}</p>
        <p className="text-xs text-muted-foreground">{ROLE_LABEL[user.role]}</p>
      </div>
    </div>
  );
}

/** "Dr. Leila Benali" → "LB"; titles are skipped. */
function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => !/^(dr|prof|mr|mrs|ms)\.?$/i.test(word));
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((word) => word[0]?.toUpperCase() ?? "").join("") || "?";
}

function UserBadgeSkeleton() {
  return <div className="h-9 w-36 animate-pulse rounded-full bg-muted" />;
}

/** Placeholder shown while a page loads its data. */
export function ContentSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-9 w-72 animate-pulse rounded-md bg-muted" />
      <div className="h-5 w-96 max-w-full animate-pulse rounded-md bg-muted" />
      <div className="grid gap-4 pt-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="h-56 animate-pulse rounded-xl bg-muted" />
        <div className="h-56 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}
