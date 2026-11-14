-- CreateTable
CREATE TABLE "AssignedPractice" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "conceptId" TEXT,
    "sectionId" TEXT,
    "studentId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "assignedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssignedPractice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssignedPractice_studentId_idx" ON "AssignedPractice"("studentId");

-- CreateIndex
CREATE INDEX "AssignedPractice_sectionId_idx" ON "AssignedPractice"("sectionId");

-- CreateIndex
CREATE INDEX "AssignedPractice_courseId_createdAt_idx" ON "AssignedPractice"("courseId", "createdAt");

-- AddForeignKey
ALTER TABLE "AssignedPractice" ADD CONSTRAINT "AssignedPractice_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedPractice" ADD CONSTRAINT "AssignedPractice_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedPractice" ADD CONSTRAINT "AssignedPractice_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedPractice" ADD CONSTRAINT "AssignedPractice_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignedPractice" ADD CONSTRAINT "AssignedPractice_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
