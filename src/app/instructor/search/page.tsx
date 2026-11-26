import type { Metadata } from "next";
import { SearchPage, type SearchParams } from "@/components/shared/search-page";

export const metadata: Metadata = { title: "Search · Schola" };

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SearchPage role="INSTRUCTOR" searchParams={searchParams} />;
}
