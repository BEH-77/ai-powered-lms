import { getCurrentUser } from "@/lib/authz";
import { readStored } from "@/lib/storage";
import { enrollmentIn, teachesCourse } from "@/server/access";
import { getMaterialFile } from "@/server/materials";

// Serves an uploaded course file (FR-025). Only instructors of the course
// and students enrolled in it may open it; everyone else gets "not found".
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ materialId: string }> }
) {
  const { materialId } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in to open course materials.", { status: 401 });

  const material = await getMaterialFile(materialId);
  if (!material) return new Response("Not found", { status: 404 });
  const allowed =
    user.role === "INSTRUCTOR"
      ? await teachesCourse(user.id, material.courseId)
      : (await enrollmentIn(user.id, material.courseId)) !== null;
  if (!allowed) return new Response("Not found", { status: 404 });

  let bytes: Buffer;
  try {
    bytes = await readStored(material.storagePath);
  } catch {
    return new Response("This file is no longer available.", { status: 404 });
  }
  const safeName = material.fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": material.mimeType,
      "Content-Length": String(bytes.length),
      // PDFs open in the browser (so #page= works); other types download.
      "Content-Disposition": `${material.mimeType === "application/pdf" ? "inline" : "attachment"}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
