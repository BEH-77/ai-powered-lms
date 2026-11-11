import { ContentSkeleton } from "@/components/layout/app-shell";

/**
 * Loading placeholder for a signed-in page. Every page folder re-exports it
 * from a `loading.tsx`, which gives the page its own loading boundary so
 * that moving between pages shows a placeholder at once (Next.js "instant
 * navigation"). tests/structure.test.ts checks that no page is missing one.
 */
export default function PageLoading() {
  return <ContentSkeleton />;
}
