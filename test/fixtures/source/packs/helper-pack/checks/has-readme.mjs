import { existsSync } from "node:fs";
import { join } from "node:path";

export default function hasReadme(input) {
  if (existsSync(join(input.root, "README.md"))) return [];
  return [{ file: "README.md", line: 1, message: "The repository has no README.md." }];
}
