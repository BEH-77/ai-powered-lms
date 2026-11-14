-- CreateEnum
CREATE TYPE "AiTutorRole" AS ENUM ('STUDENT', 'TUTOR');

-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "aiTutorEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AiTutorMessage" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "assignmentQuestionId" TEXT,
    "sessionId" TEXT,
    "role" "AiTutorRole" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiTutorMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiTutorMessage_assignmentId_studentId_createdAt_idx" ON "AiTutorMessage"("assignmentId", "studentId", "createdAt");

-- CreateIndex
CREATE INDEX "AiTutorMessage_sessionId_createdAt_idx" ON "AiTutorMessage"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "AiTutorMessage_studentId_createdAt_idx" ON "AiTutorMessage"("studentId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiTutorMessage" ADD CONSTRAINT "AiTutorMessage_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTutorMessage" ADD CONSTRAINT "AiTutorMessage_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTutorMessage" ADD CONSTRAINT "AiTutorMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PracticeSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
