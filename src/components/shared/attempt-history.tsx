import { displayTimestamp, points } from "@/lib/lms";
import type { Attempt } from "@/server/repositories/submissions";
import { Fold } from "./lms";
import { DetailList, Stack, Text } from "./layout";

export function AttemptHistory({ attempts, submittedAt, showSuggestions, scoreVisible }: {
  attempts: Attempt[]; submittedAt: string | null; showSuggestions?: boolean; scoreVisible: boolean;
}) {
  return <Stack gap="sm">{attempts.map((attempt) => <Fold key={attempt.attempt_id}
    label={`Attempt ${attempt.attempt_number}${submittedAt && attempt.attempted_at > submittedAt ? " · Practice" : ""} · ${displayTimestamp(attempt.attempted_at)}`}>
    <Stack gap="sm">
      {attempt.selections.length > 0 && <ul>{attempt.selections.map((option) =>
        <li key={option.label}><Text>{option.label}. {option.text}</Text></li>)}</ul>}
      {attempt.answer_text && <Text preserve>{attempt.answer_text}</Text>}
      <DetailList items={[
        ...(scoreVisible ? [{ label: "Answer check", value: attempt.is_correct === null ? "Instructor review" : attempt.is_correct === 1 ? "Correct" : "Incorrect" }] : []),
        ...(showSuggestions && attempt.ai_score !== null ? [{ label: "Suggested points", value: points(attempt.ai_score) }] : []),
        ...(attempt.final_score !== null ? [{ label: "Instructor points", value: `${points(attempt.final_score)}/${points(attempt.points)}` }] : []),
        { label: "Time spent", value: attempt.time_spent === null ? "—" : `${attempt.time_spent}s` },
      ]} />
    </Stack>
  </Fold>)}</Stack>;
}
