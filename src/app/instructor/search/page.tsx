import { SearchPage } from "@/components/shared/search-page";
import type { PageQuery } from "@/components/shared/lms";
export default function Page({ searchParams }: { searchParams: PageQuery }) {
  return <SearchPage role="INSTRUCTOR" searchParams={searchParams} />;
}
