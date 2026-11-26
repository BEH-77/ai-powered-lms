import Form from "next/form";
import { RowText, Stack } from "@/components/shared/layout";
import { Card, EmptyState, PageHeader, RowLink, inputClass, param } from "@/components/shared/ui";
import { buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/authz";
import { ROLE_HOME, type Role } from "@/lib/roles";
import { searchSchola, SEARCH_LIMIT } from "@/server/search";

export type SearchParams = Promise<{ q?: string | string[] }>;

export async function SearchPage({ role, searchParams }: { role: Role; searchParams: SearchParams }) {
  const user = await requireRole(role);
  const term = (param((await searchParams).q) ?? "").trim().slice(0, 120);
  const groups = await searchSchola(user, term);

  return (
    <>
      <PageHeader title="Search Schola" subtitle="Find pages, courses, assignments, assessments, concepts, and materials." />
      <Stack>
        <Card>
          <Form action={`${ROLE_HOME[role]}/search`} role="search" aria-label="Search content" className="flex items-center gap-2">
            <input key={term} name="q" type="search" aria-label="Search term" defaultValue={term}
              maxLength={120} placeholder="Title, course code, or keyword" className={`${inputClass} min-w-0 flex-1`} />
            <button type="submit" className={buttonVariants({ size: "lg" })}>Search</button>
          </Form>
        </Card>
        {term && groups.length === 0 && (
          <Card className="wrap-anywhere">
            <EmptyState title={`No results for “${term}”`}>Try a different title, course code, or keyword.</EmptyState>
          </Card>
        )}
        {groups.map(group => (
          <Card key={group.label} title={group.label}>
            <ul>
              {group.matches.map(item => (
                <li key={item.href}>
                  {group.label === "Materials" ? (
                    <a href={item.href} className="block rounded-md border-b px-3 py-3 hover:bg-muted">
                      <RowText title={item.title} detail={item.detail} />
                    </a>
                  ) : (
                    <RowLink href={item.href}><RowText title={item.title} detail={item.detail} /></RowLink>
                  )}
                </li>
              ))}
            </ul>
            {group.matches.length === SEARCH_LIMIT && (
              <p className="mt-3 text-sm text-muted-foreground">Showing the first {SEARCH_LIMIT} matches. Refine your search to narrow the list.</p>
            )}
          </Card>
        ))}
      </Stack>
    </>
  );
}
