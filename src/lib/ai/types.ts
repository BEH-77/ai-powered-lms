// The one interface every AI feature goes through. v1 only has the
// simulated implementation (mock.ts); a real one would call the Anthropic
// API from the server. Whatever the AI returns is stored as a proposal or a
// draft: an instructor always decides what students see.

import type { CourseAnswer, CourseFacts, SuggestionInput } from "@/lib/ai/course-assistant";
import type { TutorInput, TutorReply } from "@/lib/ai/tutor";
import type {
  DraftCorrection,
  GradingConcept,
  GradingInput,
  GradingQuestion,
} from "@/lib/ai/grading";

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

export type ProposedRubric = {
  /** Weights are whole percentages that add up to 100. */
  criteria: { name: string; description: string; weight: number }[];
  /** Names of the assignment's concepts a correct answer must show. */
  requiredConcepts: string[];
};

export type Guidance = {
  /** True when the student asked for the finished answer and was refused (FR-024). */
  refused: boolean;
  text: string;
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
   * Rates a written practice answer (short answer, explanation or code)
   * against what a correct answer contains. The feedback never contains the
   * solution: the student may still try again.
   */
  rateAnswer(input: {
    type: Exclude<QuestionKind, "MCQ">;
    modelAnswer: string;
    answer: string;
    sourceLabel: string | null;
  }): Promise<AnswerRating>;

  /**
   * FR-023: a guiding question for a student who just answered incorrectly.
   * It points at what to reconsider without giving the answer.
   */
  followUp(input: {
    type: QuestionKind;
    conceptName: string;
    modelAnswer: string;
    /** The written answer, or the text of the option the student chose. */
    answer: string;
    sourceLabel: string | null;
  }): Promise<string>;

  /**
   * FR-022, FR-024: "Ask Schola". Answers a student's request for help with
   * guidance only. A request for the finished answer is refused, and on
   * graded work nothing the student could hand in is ever produced.
   */
  guide(input: {
    message: string;
    conceptName: string;
    sourceLabel: string | null;
    /** True on an active graded assignment. */
    graded: boolean;
  }): Promise<Guidance>;

  /**
   * "Ask AI": one tutor reply in a student's conversation. On graded work it
   * explains, hints and asks, never gives the answer (src/lib/ai/tutor.ts).
   * Throws TutorUnavailable (src/lib/ai/groq.ts) when the provider fails.
   */
  tutorReply(input: TutorInput): Promise<TutorReply>;

  /**
   * FR-036: words the recurring misconception behind a set of incorrect
   * answers on one concept, as one sentence. The counts and the evidence
   * excerpts are not the AI's: they are taken from the responses directly.
   */
  nameMisconception(input: {
    conceptName: string;
    incorrectAnswers: string[];
  }): Promise<string>;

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

  /**
   * FR-045: the next message of the grading-criteria conversation — a
   * question asking the instructor what correct answers must contain.
   */
  nextCriteriaQuestion(input: {
    questionTypes: string[];
    conceptNames: string[];
    /** The instructor's answers so far, oldest first. */
    answers: string[];
  }): Promise<string>;

  /**
   * FR-046: a weighted rubric and the required concepts, proposed from the
   * instructor's answers. Nothing is used for grading until the instructor
   * approves it.
   */
  proposeRubric(input: {
    questionTypes: string[];
    conceptNames: string[];
    answers: string[];
  }): Promise<ProposedRubric>;

  /**
   * FR-049, FR-050: a draft correction and score for one answer, using the
   * instructor-approved rubric, with the passage of the answer it rests on.
   * It is a draft: only an instructor's approval makes it a grade.
   */
  draftCorrection(input: GradingInput): Promise<DraftCorrection>;

  /** FR-051: a concise summary of one student answer, for the instructor. */
  summarizeAnswer(input: {
    question: GradingQuestion;
    answer: string;
    concepts: GradingConcept[];
  }): Promise<string>;

  /** FR-058: what to add to the course resources for a concept with a coverage gap. */
  suggestResourceAddition(input: SuggestionInput): Promise<string>;

  /**
   * FR-060: answers an instructor's question about one course, using only the
   * saved statistics and evidence it is given. It never names a student.
   */
  answerCourseQuestion(input: {
    question: string;
    facts: CourseFacts;
    /** The concept of the previous answer, for follow-up questions. */
    topicConceptId?: string | null;
  }): Promise<CourseAnswer>;
}
