// The one interface every AI feature goes through. v1 only has the
// simulated implementation (mock.ts); a real one would call the Anthropic
// API from the server. Whatever the AI returns is stored as a proposal or a
// draft: an instructor always decides what students see.

export type ProposedConcept = {
  name: string;
  description: string;
  emphasized: boolean;
  pageStart: number;
  pageEnd: number;
};

export type QuestionKind = "MCQ" | "SHORT" | "EXPLANATION" | "CODE";

export type SourceRange = {
  materialId: string;
  fileName: string;
  pageStart: number;
  pageEnd: number;
};

export type ProposedQuestion = {
  type: QuestionKind;
  /** 1 (easiest) to 3 (hardest). */
  difficulty: 1 | 2 | 3;
  prompt: string;
  modelAnswer: string;
  explanation: string;
  /** Only for MCQ; exactly one option is correct. */
  options: { text: string; isCorrect: boolean }[];
  /** Guiding hints that do not reveal the answer. */
  hints: string[];
  /** Where the question comes from, when the concept has a source (FR-014). */
  source: { materialId: string; page: number } | null;
};

export interface AiService {
  /** FR-009: concepts found in an uploaded resource, with where they appear. */
  proposeConcepts(input: {
    courseCode: string;
    fileName: string;
    pageCount: number | null;
  }): Promise<ProposedConcept[]>;

  /** FR-013: practice questions for a concept, based on the course resources. */
  generateQuestions(input: {
    concept: { name: string; description: string };
    sources: SourceRange[];
  }): Promise<ProposedQuestion[]>;
}
