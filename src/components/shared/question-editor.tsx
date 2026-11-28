import { difficulties } from "@/server/questions";
import type { Question, QuestionKind } from "@/server/repositories/questions";
import { Area, Choices, Fold, Input, Picker } from "./lms";
import { CheckItem } from "./form";
import { Stack } from "./layout";
import { SubmitButton } from "./submit-button";

export function QuestionEditor({ action, kind, question }: {
  action: (form: FormData) => Promise<void>; kind: QuestionKind; question?: Question;
}) {
  const options = Array.from({ length: 26 }, (_, index) => question?.options[index] ?? null);
  const optionRow = (index: number) => <Stack gap="sm" key={index}>
    <Input name="option" label={`Option ${String.fromCharCode(65 + index)}`} maxLength={500} defaultValue={options[index]?.text} />
    <CheckItem id={`correct-${index}`} name="correct" value={String(index)} defaultChecked={options[index]?.correct} compact label={`Option ${String.fromCharCode(65 + index)} is correct`} />
  </Stack>;
  return <form action={action}><Stack gap="sm">
    <input type="hidden" name="kind" value={kind} />
    <Area name="prompt" label="Question prompt" maxLength={2000} defaultValue={question?.question_text} required />
    <Picker name="difficulty" label="Difficulty" defaultValue={question?.difficulty ?? "Medium"}><Choices items={difficulties} /></Picker>
    <Input name="points" label="Points" min={0} max={9999.99} step="0.01" type="number" defaultValue={question?.points} required />
    <Area name="rubric" label="Grading rubric" maxLength={1000} defaultValue={question?.grading_rubric ?? ""} />
    {kind === "MCQ" && <>
      <CheckItem id="multiple" name="multiple" value="1" defaultChecked={question?.multiple} label="Allow multiple selections" />
      {options.slice(0, 4).map((_, index) => optionRow(index))}
      <Fold label="More answer options"><Stack gap="sm">{options.slice(4).map((_, index) => optionRow(index + 4))}</Stack></Fold>
    </>}
    {kind === "Short answer" && <>
      <Area name="model" label="Model answer" maxLength={2000} defaultValue={question?.model_answer ?? ""} required />
      <Area name="accepted" label="Accepted alternatives" maxLength={12000} defaultValue={question?.accepted.join("\n")} hint="Enter one alternative wording per line." />
    </>}
    {kind === "Essay" && <>
      <Input name="min" label="Minimum words" type="number" min={0} max={32767} defaultValue={question?.min_words ?? ""} />
      <Input name="max" label="Maximum words" type="number" min={0} max={32767} defaultValue={question?.max_words ?? ""} />
    </>}
    <SubmitButton pendingLabel="Saving…">{question ? "Save question" : "Add question"}</SubmitButton>
  </Stack></form>;
}
