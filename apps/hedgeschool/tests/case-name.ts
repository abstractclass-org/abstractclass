// A case's name in the reporters' lists (page-log-reporter.ts, skip-reporter.ts): its file and line, then its title.
import { relative } from "node:path";
import type { TestCase } from "@playwright/test/reporter";

export function caseName(test: TestCase): string {
  const file = relative(process.cwd(), test.location.file).replaceAll("\\", "/");
  // titlePath(): the root, the project and the file, then the describes and the case's own title
  return `${file}:${test.location.line} "${test.titlePath().slice(3).join(" > ")}"`;
}
