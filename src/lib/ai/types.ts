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

export interface AiService {
  /** FR-009: concepts found in an uploaded resource, with where they appear. */
  proposeConcepts(input: {
    courseCode: string;
    fileName: string;
    pageCount: number | null;
  }): Promise<ProposedConcept[]>;
}
