-- CreateTable
CREATE TABLE "CourseChatMessage" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "author" "CriteriaAuthor" NOT NULL,
    "text" TEXT NOT NULL,
    "headline" TEXT,
    "linkLabel" TEXT,
    "linkHref" TEXT,
    "conceptId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseChatMessage_seq_key" ON "CourseChatMessage"("seq");

-- CreateIndex
CREATE INDEX "CourseChatMessage_courseId_userId_seq_idx" ON "CourseChatMessage"("courseId", "userId", "seq");

-- AddForeignKey
ALTER TABLE "CourseChatMessage" ADD CONSTRAINT "CourseChatMessage_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseChatMessage" ADD CONSTRAINT "CourseChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseChatMessage" ADD CONSTRAINT "CourseChatMessage_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "Concept"("id") ON DELETE SET NULL ON UPDATE CASCADE;
