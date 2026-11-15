import { PageTransition } from "@/components/layout/page-transition";

// Remounts on every navigation inside this segment, so pages animate in and out.
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
