import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Local file storage for uploaded course materials (v1). Files live under
// UPLOAD_DIR (default ./uploads, git-ignored). Stored paths are generated
// here and never taken from user input.

export function uploadRoot(): string {
  // The folder is chosen at run time, so the bundler must not trace it.
  return path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || "./uploads");
}

/** Absolute path for a stored relative path; refuses anything outside the upload folder. */
function resolveInside(relativePath: string): string {
  const root = uploadRoot();
  const absolute = path.resolve(/* turbopackIgnore: true */ root, relativePath);
  if (absolute !== root && !absolute.startsWith(root + path.sep)) {
    throw new Error("Path is outside the upload folder.");
  }
  return absolute;
}

/** Saves bytes under `folder` with a random name and returns the relative path. */
export async function storeFile(folder: string, extension: string, bytes: Uint8Array) {
  const relativePath = path.posix.join(folder, `${randomUUID()}.${extension}`);
  await storeFileAt(relativePath, bytes);
  return relativePath;
}

/** Saves bytes at a fixed relative path (used by the seed so re-runs overwrite). */
export async function storeFileAt(relativePath: string, bytes: Uint8Array) {
  const absolute = resolveInside(relativePath);
  await mkdir(/* turbopackIgnore: true */ path.dirname(absolute), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ absolute, bytes);
}

/** Deletes a stored file; a file that is already gone is not an error. */
export async function removeStored(relativePath: string): Promise<void> {
  await rm(/* turbopackIgnore: true */ resolveInside(relativePath), { force: true });
}

export async function readStored(relativePath: string): Promise<Buffer> {
  return readFile(/* turbopackIgnore: true */ resolveInside(relativePath));
}
