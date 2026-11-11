import { redirect } from "next/navigation";

// The proxy (src/proxy.ts) sends "/" to the right home page for signed-in
// users. This is only a fallback for anyone who reaches it otherwise.
export default function Home() {
  redirect("/sign-in");
}
