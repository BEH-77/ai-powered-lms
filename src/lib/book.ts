// Shared by the answer book (client) and the assignment actions (server).

/** Hidden form field carrying the open page of the book through form posts. */
export const BOOK_PAGE_FIELD = "bookPage";

/** What an autosave on a page turn returns. */
export type AutosaveResult = { ok: true; savedAt: string } | { ok: false; error: string };
