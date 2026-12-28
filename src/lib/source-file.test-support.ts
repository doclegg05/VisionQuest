import { readFileSync, type PathLike } from "node:fs";

/** Source checks compare logical lines even in a Git checkout with CRLF. */
export function readSourceText(file: PathLike): string {
  return readFileSync(file, "utf8").replaceAll("\r\n", "\n");
}

/** Route names, import keys and checked-in baselines use forward slashes. */
export function sourcePath(file: string): string {
  return file.replaceAll("\\", "/");
}
