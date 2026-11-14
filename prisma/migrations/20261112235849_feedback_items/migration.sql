-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('DRAFT', 'APPROVED');

-- CreateTable
CREATE TABLE "Feedback" (
    "gradeId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "aiText" TEXT NOT NULL,
    "finalText" TEXT,
    "status" "FeedbackStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("gradeId","questionId")
);

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_gradeId_questionId_fkey" FOREIGN KEY ("gradeId", "questionId") REFERENCES "GradeItem"("gradeId", "questionId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- NFR-17 / FR-054: feedback that is not approved can never be released. Written
-- by hand (Prisma has no syntax for check constraints).
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_released_only_when_approved"
  CHECK ("releasedAt" IS NULL OR "status" = 'APPROVED');
