-- CreateEnum
CREATE TYPE "CriteriaAuthor" AS ENUM ('SCHOLA', 'INSTRUCTOR');

-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "rubricApprovedAt" TIMESTAMP(3),
ADD COLUMN     "rubricApprovedById" TEXT;

-- AlterTable
ALTER TABLE "AssignmentConcept" ADD COLUMN     "required" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CriteriaMessage" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "author" "CriteriaAuthor" NOT NULL,
    "authorId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CriteriaMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RubricCriterion" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "weight" INTEGER NOT NULL,

    CONSTRAINT "RubricCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CriteriaMessage_seq_key" ON "CriteriaMessage"("seq");

-- CreateIndex
CREATE INDEX "CriteriaMessage_assignmentId_seq_idx" ON "CriteriaMessage"("assignmentId", "seq");

-- CreateIndex
CREATE INDEX "RubricCriterion_assignmentId_position_idx" ON "RubricCriterion"("assignmentId", "position");

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_rubricApprovedById_fkey" FOREIGN KEY ("rubricApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CriteriaMessage" ADD CONSTRAINT "CriteriaMessage_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CriteriaMessage" ADD CONSTRAINT "CriteriaMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RubricCriterion" ADD CONSTRAINT "RubricCriterion_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
