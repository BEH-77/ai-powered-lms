-- AlterTable
ALTER TABLE "Grade" ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "releasedById" TEXT;

-- AddForeignKey
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- NFR-17: a grade that is not approved can never be released. Written by hand
-- (Prisma has no syntax for check constraints).
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_released_only_when_approved"
  CHECK ("releasedAt" IS NULL OR "status" = 'APPROVED');
