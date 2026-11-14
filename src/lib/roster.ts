import { parseCsv } from "@/lib/csv";

// FR-006: reading a class roster from a CSV file.
// Expected columns (any order, header required): email, name, and
// optionally section. "first name" + "last name" also work instead of name.

export type RosterRow = { line: number; email: string; name: string; section: string | null };

export type RosterParse = { rows: RosterRow[]; problems: string[] };

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_ROSTER_ROWS = 500;

export function parseRoster(text: string): RosterParse {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], problems: ["The file is empty."] };

  const header = table[0].map((cell) => cell.toLowerCase().replace(/[^a-z]/g, ""));
  const column = (...names: string[]) => header.findIndex((cell) => names.includes(cell));
  const emailAt = column("email", "universityemail", "mail");
  const nameAt = column("name", "fullname", "student", "studentname");
  const firstAt = column("firstname", "first");
  const lastAt = column("lastname", "last");
  const sectionAt = column("section");

  if (emailAt < 0) {
    return { rows: [], problems: ['The first row must contain a column called "email".'] };
  }
  if (nameAt < 0 && (firstAt < 0 || lastAt < 0)) {
    return {
      rows: [],
      problems: ['The first row must contain a "name" column (or "first name" and "last name").'],
    };
  }
  if (table.length - 1 > MAX_ROSTER_ROWS) {
    return { rows: [], problems: [`A roster can have at most ${MAX_ROSTER_ROWS} students.`] };
  }

  const rows: RosterRow[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    const line = i + 1;
    const email = (cells[emailAt] ?? "").toLowerCase();
    const name =
      nameAt >= 0
        ? (cells[nameAt] ?? "")
        : `${cells[firstAt] ?? ""} ${cells[lastAt] ?? ""}`.trim();
    if (!EMAIL_PATTERN.test(email)) {
      problems.push(`Line ${line}: "${cells[emailAt] ?? ""}" is not an email address.`);
      continue;
    }
    if (name === "") {
      problems.push(`Line ${line}: the name is missing for ${email}.`);
      continue;
    }
    if (seen.has(email)) {
      problems.push(`Line ${line}: ${email} appears more than once.`);
      continue;
    }
    seen.add(email);
    rows.push({
      line,
      email,
      name: name.slice(0, 120),
      section: sectionAt >= 0 && cells[sectionAt] ? cells[sectionAt] : null,
    });
  }
  return { rows, problems };
}

/** "B", "section b" and "Section B" all name the same section. */
export function sameSectionName(a: string, b: string): boolean {
  const normalize = (value: string) =>
    value.toLowerCase().replace(/^section\s*/, "").trim();
  return normalize(a) === normalize(b);
}
