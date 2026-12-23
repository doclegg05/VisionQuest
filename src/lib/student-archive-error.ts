/** The most a student's files may add up to in one archive. */
export const ARCHIVE_FILES_LIMIT_MB = 50;

/**
 * The student has more files than one archive can hold, so none was made.
 * Trying again gives the same answer. The message is written for staff.
 */
export class ArchiveTooLargeError extends Error {
  constructor() {
    super(`This student has more than ${ARCHIVE_FILES_LIMIT_MB} MB of files, which is too much for one archive.`);
    this.name = "ArchiveTooLargeError";
  }
}
