// Writes schemas/*.schema.json from the format definitions in src/formats.
// A test fails when the committed files differ from what this would write.

import { writeFileSync } from "node:fs";
import { FORMATS, renderJsonSchema } from "../src/formats/index.ts";

for (const format of Object.values(FORMATS)) {
  writeFileSync(
    new URL(`../schemas/${format.schemaFile}`, import.meta.url),
    renderJsonSchema(format),
  );
}
