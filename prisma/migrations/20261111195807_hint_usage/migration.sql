-- CreateTable
CREATE TABLE "HintUsage" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "hintId" TEXT NOT NULL,
    "sessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HintUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HintUsage_studentId_createdAt_idx" ON "HintUsage"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "HintUsage_sessionId_idx" ON "HintUsage"("sessionId");

-- AddForeignKey
ALTER TABLE "HintUsage" ADD CONSTRAINT "HintUsage_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HintUsage" ADD CONSTRAINT "HintUsage_hintId_fkey" FOREIGN KEY ("hintId") REFERENCES "Hint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HintUsage" ADD CONSTRAINT "HintUsage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PracticeSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
