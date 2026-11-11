// Plain text analysis used by the simulated AI to judge written answers:
// which key terms of the model answer does the student's answer mention?

const STOP_WORDS = new Set(
  `about above after again against also although always among and another any are because
  been before being below between both but cannot could does doing down during each either
  else even ever every example from further given gives have having here however into its
  itself just less like made make makes many means more most much must need needs never
  not only once one onto other others ours over rather same should since some still such
  than that the their theirs them then there therefore these they this those through thus
  too under until upon used uses using very want well were what when where whether which
  while will with within without would your yours instead whose into take takes taken`
    .split(/\s+/)
    .filter(Boolean)
);

export function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9][a-z0-9'²()]*/g) ?? [];
}

export function wordCount(text: string): number {
  return text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
}

/** Crude stem so "institutions" matches "institution" and "multiplied" matches "multiply". */
function stem(word: string): string {
  return word.replace(/[^a-z0-9²]/g, "").slice(0, 5);
}

/** The significant words of a model answer, at most `max`, in their original order. */
export function keyTerms(modelAnswer: string, max = 10): string[] {
  const seen = new Set<string>();
  const candidates: { word: string; index: number }[] = [];
  words(modelAnswer).forEach((raw, index) => {
    const word = raw.replace(/[^a-z0-9²]/g, "");
    if (word.length < 4 || STOP_WORDS.has(word)) return;
    const key = stem(word);
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ word, index });
  });
  return candidates
    .sort((a, b) => b.word.length - a.word.length || a.index - b.index)
    .slice(0, max)
    .sort((a, b) => a.index - b.index)
    .map((c) => c.word);
}

export type Coverage = { matched: string[]; missing: string[]; ratio: number };

/** Which key terms of the model answer appear in the student's answer. */
export function coverage(modelAnswer: string, answer: string): Coverage {
  const terms = keyTerms(modelAnswer);
  const answerStems = new Set(words(answer).map(stem));
  const matched = terms.filter((term) => answerStems.has(stem(term)));
  const missing = terms.filter((term) => !answerStems.has(stem(term)));
  return { matched, missing, ratio: terms.length === 0 ? 0 : matched.length / terms.length };
}

/** "a, b and c" */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Splits a model answer into its sentences ("ideas"). */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z"(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** The ideas (sentences) of the model answer that the student's answer does not cover. */
export function missingIdeas(modelAnswer: string, answer: string): string[] {
  return sentences(modelAnswer).filter((sentence) => {
    const { matched, missing } = coverage(sentence, answer);
    const total = matched.length + missing.length;
    return total > 0 && matched.length / total < 0.5;
  });
}
