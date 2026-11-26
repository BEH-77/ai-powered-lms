import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { CourseTabs } from "@/components/shared/course-tabs";
import { FileDrop } from "@/components/shared/file-drop";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmptyState,
  Field,
  Flash,
  PageHeader,
  Pill,
  inputClass,
  type PillTone,
} from "@/components/shared/ui";
import { AI_LABEL } from "@/lib/ai";
import { requireCourseInstructor } from "@/lib/authz";
import { db } from "@/lib/db";
import { FILE_TYPES, materialHref, maxUploadMb, rangeLabel } from "@/lib/materials";
import { getConceptsWithSources, getMaterials } from "@/server/materials";
import {
  addConceptAction,
  conceptAction,
  publishConceptsAction,
  setModuleAction,
  uploadMaterialsAction,
} from "./actions";

export const metadata: Metadata = { title: "Course materials · Schola" };

const STATUS: Record<string, { label: string; tone: PillTone }> = {
  QUEUED: { label: "Queued", tone: "neutral" },
  PROCESSING: { label: "Processing", tone: "blue" },
  PROCESSED: { label: "Processed", tone: "green" },
  FAILED: { label: "Failed", tone: "red" },
};

// WF-09 · Course materials: upload, concept mapping and emphasis (FR-007–FR-011).
export default async function CourseMaterialsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const { courseId } = await params;
  await requireCourseInstructor(courseId);
  const { notice, error } = await searchParams;
  const [course, materials, concepts] = await Promise.all([
    db.course.findUnique({ where: { id: courseId }, select: { title: true, code: true } }),
    getMaterials(courseId),
    getConceptsWithSources(courseId),
  ]);
  if (!course) notFound();
  const proposed = concepts.filter((c) => c.status === "PROPOSED");

  return (
    <>
      <PageHeader
        title="Course materials"
        subtitle={`Organize resources and learning concepts · ${course.title}`}
        back={{ href: "/instructor/courses", label: "My courses" }}
      />
      <CourseTabs courseId={courseId} current="materials" />
      <Flash notice={notice} error={error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Materials">
          <form action={uploadMaterialsAction} className="space-y-3">
            <input type="hidden" name="courseId" value={courseId} />
            <FileDrop
              name="files"
              accept={`.pdf,.pptx,.docx,${Object.values(FILE_TYPES).join(",")}`}
              extensions={Object.keys(FILE_TYPES)}
              maxMb={maxUploadMb()}
              label="PDF, PPTX or DOCX"
            />
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Module or week (optional)" htmlFor="module" className="min-w-40 flex-1">
                <input
                  id="module"
                  name="module"
                  maxLength={40}
                  placeholder="Week 7"
                  className={inputClass}
                />
              </Field>
              <SubmitButton pendingLabel="Uploading…">Upload</SubmitButton>
            </div>
          </form>

          <h3 className="mt-6 mb-2 text-sm font-semibold">Uploaded resources</h3>
          {materials.length === 0 ? (
            <EmptyState title="No materials yet">
              Upload your lecture slides or readings to get concept proposals.
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {materials.map((material) => (
                <li
                  key={material.id}
                  className="rounded-lg border border-primary/15 bg-primary/5 px-3.5 py-2.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={materialHref(material.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold underline-offset-4 hover:text-primary hover:underline"
                    >
                      {material.fileName}
                    </a>
                    <Pill tone={STATUS[material.status].tone}>{STATUS[material.status].label}</Pill>
                  </div>
                  <p className="mt-0.5 text-muted-foreground">
                    {material.module ?? "No module"} • {material._count.sources} concept
                    {material._count.sources === 1 ? "" : "s"}
                    {material.pageCount ? ` • ${material.pageCount} pages` : ""} •{" "}
                    {(material.sizeBytes / 1024 / 1024).toFixed(material.sizeBytes > 1048576 ? 1 : 2)} MB
                  </p>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs font-semibold text-primary">
                      Change module
                    </summary>
                    <form action={setModuleAction} className="mt-2 flex items-center gap-2">
                      <input type="hidden" name="courseId" value={courseId} />
                      <input type="hidden" name="materialId" value={material.id} />
                      <input
                        name="module"
                        aria-label={`Module or week for ${material.fileName}`}
                        defaultValue={material.module ?? ""}
                        maxLength={40}
                        placeholder="Week 7"
                        className={`${inputClass} max-w-48`}
                      />
                      <SubmitButton variant="outline">Save</SubmitButton>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Extracted concepts"
          action={<Pill tone="neutral">{AI_LABEL}</Pill>}
        >
          {concepts.length === 0 ? (
            <EmptyState title="No concepts yet">
              Concepts proposed from your uploads appear here for review.
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {concepts.map((concept) => (
                <li key={concept.id} id={`concept-${concept.id}`} className="scroll-mt-24 py-3">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-semibold">
                          {concept.emphasized && (
                            <>
                              <Star className="size-3.5 fill-primary text-primary" aria-hidden />
                              <span className="sr-only">Emphasized: </span>
                            </>
                          )}
                          {concept.name}
                        </span>
                        <span className="block text-muted-foreground">
                          {concept.sources.length === 0
                            ? "No source linked"
                            : concept.sources
                                .map((s) => rangeLabel(s.material.fileName, s.pageStart, s.pageEnd))
                                .join(" • ")}
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        <Pill tone={concept.status === "PUBLISHED" ? "green" : "amber"}>
                          {concept.status === "PUBLISHED" ? "Published" : "Proposed"}
                        </Pill>
                        <Pill>Edit</Pill>
                      </span>
                    </summary>

                    <form action={conceptAction} className="mt-3 space-y-3 rounded-lg bg-muted/60 p-3">
                      <input type="hidden" name="courseId" value={courseId} />
                      <input type="hidden" name="conceptId" value={concept.id} />
                      <Field label="Name" htmlFor={`name-${concept.id}`}>
                        <input
                          id={`name-${concept.id}`}
                          name="name"
                          required
                          maxLength={80}
                          defaultValue={concept.name}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Description" htmlFor={`description-${concept.id}`}>
                        <textarea
                          id={`description-${concept.id}`}
                          name="description"
                          rows={2}
                          maxLength={500}
                          defaultValue={concept.description}
                          className={inputClass}
                        />
                      </Field>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="emphasized"
                          defaultChecked={concept.emphasized}
                          className="size-4 accent-primary"
                        />
                        Emphasized: students see a ★ next to this concept
                      </label>
                      {concept.sources.length > 0 && (
                        <ul className="text-xs text-muted-foreground">
                          {concept.sources.map((source) => (
                            <li key={source.id}>
                              Source:{" "}
                              <a
                                href={materialHref(source.material.id, source.pageStart)}
                                target="_blank"
                                rel="noreferrer"
                                className="font-medium text-primary underline-offset-4 hover:underline"
                              >
                                {source.material.fileName},{" "}
                                {rangeLabel(source.material.fileName, source.pageStart, source.pageEnd)}
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <SubmitButton name="intent" value="save">
                          Save
                        </SubmitButton>
                        {concept.status === "PROPOSED" && (
                          <>
                            <SubmitButton name="intent" value="remove" variant="destructive">
                              Remove
                            </SubmitButton>
                            {concepts.length > 1 && (
                              <span className="flex items-center gap-2">
                                <select
                                  name="mergeInto"
                                  aria-label={`Merge ${concept.name} into`}
                                  className={`${inputClass} max-w-52`}
                                  defaultValue=""
                                >
                                  <option value="" disabled>
                                    Merge into…
                                  </option>
                                  {concepts
                                    .filter((other) => other.id !== concept.id)
                                    .map((other) => (
                                      <option key={other.id} value={other.id}>
                                        {other.name}
                                      </option>
                                    ))}
                                </select>
                                <SubmitButton name="intent" value="merge" variant="outline">
                                  Merge
                                </SubmitButton>
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-sm text-muted-foreground">
              {proposed.length === 0
                ? "All concepts are published."
                : `${proposed.length} proposed concept${proposed.length === 1 ? " is" : "s are"} not visible to students yet.`}
            </p>
            <form action={publishConceptsAction}>
              <input type="hidden" name="courseId" value={courseId} />
              <SubmitButton disabled={proposed.length === 0} pendingLabel="Publishing…">
                Publish list
              </SubmitButton>
            </form>
          </div>

          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Add a concept yourself
            </summary>
            <form action={addConceptAction} className="mt-3 space-y-3">
              <input type="hidden" name="courseId" value={courseId} />
              <Field label="Name" htmlFor="new-name">
                <input id="new-name" name="name" required maxLength={80} className={inputClass} />
              </Field>
              <Field label="Description (optional)" htmlFor="new-description">
                <textarea
                  id="new-description"
                  name="description"
                  rows={2}
                  maxLength={500}
                  className={inputClass}
                />
              </Field>
              <SubmitButton variant="outline">Add concept</SubmitButton>
            </form>
          </details>
        </Card>
      </div>
    </>
  );
}
