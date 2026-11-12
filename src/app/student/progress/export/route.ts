import { getCurrentUser } from "@/lib/authz";
import { buildPdf } from "@/lib/pdf";
import { historyFileName, historyPdfBlocks } from "@/lib/practice-history";
import { getPracticeHistory } from "@/server/progress";

// FR-032: the signed-in student's own practice history as a PDF (dates,
// concepts, attempts and hints). There is no way to ask for someone else's:
// the student id comes from the session, never from the request.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") return new Response("Not found", { status: 404 });

  const now = new Date();
  const sessions = await getPracticeHistory(user.id);
  const pdf = buildPdf(historyPdfBlocks({ studentName: user.name, sessions, now }), {
    footer: `Schola practice history · ${user.name}`,
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `attachment; filename="${historyFileName(now)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
