-- NFR-18 (third normal form): the passage a feedback item is about is the
-- excerpt of its correction (GradeItem, same key). It was copied into Feedback
-- when drafting; the copy is removed and the value is read from GradeItem.
ALTER TABLE "Feedback" DROP COLUMN "excerpt";
