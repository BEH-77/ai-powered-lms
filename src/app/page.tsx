import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";

export const metadata: Metadata = {
  title: "Schola · Practice built from your own courses",
  description:
    "Schola combines course resources, assignments, progressive hints, and performance snapshots.",
};

// The public landing page. Signed-in users never see it: the proxy
// (src/proxy.ts) sends "/" straight to their home page.
export default function Home() {
  return <LandingPage />;
}
