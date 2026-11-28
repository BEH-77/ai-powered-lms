import "server-only";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { FormError, validId } from "@/lib/lms";

export function routeId(input: unknown) {
  const parsed = validId(input);
  if (parsed === null) notFound();
  return parsed;
}

export async function saveAndRedirect(path: string, notice: string, work: () => Promise<string | void>) {
  let destination: string | void;
  try {
    destination = await work();
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : null;
    let message = "Could not save the change. Try again.";
    if (error instanceof FormError) message = error.message;
    else if (code === "23505") message = "This record conflicts with an existing entry. Check the code, section, or seat.";
    else if (code && ["23503", "23514", "22001", "22003"].includes(code)) message = "These values conflict with the existing record. Refresh and check the form.";
    else if (code && ["ECONNREFUSED", "57P01", "57014"].includes(code)) message = "PostgreSQL is temporarily unavailable. Try again.";
    else console.error("Schola action failed", { code });
    redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`);
  }
  revalidatePath("/student", "layout");
  revalidatePath("/instructor", "layout");
  const target = destination ?? path;
  redirect(`${target}${target.includes("?") ? "&" : "?"}notice=${encodeURIComponent(notice)}`);
}
