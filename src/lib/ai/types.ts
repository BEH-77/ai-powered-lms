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

export type AnswerRating = {
  /** 0–100; the Strong / Okay / Weak rating is derived from it. */
  score: number;
  /** Short explanation for the student (FR-018). */
  feedback: string;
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

  /** FR-018: rates a free-text explanation against what a correct answer contains. */
  rateExplanation(input: {
    modelAnswer: string;
    answer: string;
    /** Where the student can re-read the material, e.g. "Lecture 6, slide 4". */
    sourceLabel: string | null;
  }): Promise<AnswerRating>;

  /**
   * FR-020: a short reason for the points a student lost on a concept in an
   * assessment. Only the points are known, so the reason is the most likely
   * issue for that concept, not a reading of the student's answer.
   */
  explainLostPoints(input: {
    conceptName: string;
    earned: number;
    max: number;
  }): Promise<string>;
}
