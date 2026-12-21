// Every rule the validator reports, with its stable id (ADR 0034).

import type { Severity } from "../formats/schema.ts";

export type RuleGroup =
  | "format"
  | "structure"
  | "size"
  | "generic"
  | "links"
  | "source"
  | "exemptions"
  | "versions";

export interface RuleInfo {
  readonly id: string;
  readonly group: RuleGroup;
  /** Default severity. Size rules report warnings and errors at two thresholds. */
  readonly severity: Severity;
  /** Whether a keelson-ignore comment can exempt a line from it. */
  readonly exemptable: boolean;
  readonly summary: string;
}

const rule = (
  id: string,
  group: RuleGroup,
  severity: Severity,
  summary: string,
  exemptable = false,
): RuleInfo => ({ id, group, severity, summary, exemptable });

export const RULES: readonly RuleInfo[] = [
  // Manifest, bundle, source file and catalog index formats
  rule("json-syntax", "format", "error", "The file is not valid JSON."),
  rule(
    "json-duplicate-key",
    "format",
    "error",
    "A key appears twice in one object.",
  ),
  rule(
    "schema-version",
    "format",
    "error",
    "The format number is newer than this CLI knows.",
  ),
  rule(
    "min-keelson",
    "format",
    "error",
    "A manifest or bundle needs a newer keelson than this one.",
  ),
  rule(
    "manifest-field",
    "format",
    "error",
    "A manifest field is missing, unknown or has the wrong form.",
  ),
  rule(
    "bundle-field",
    "format",
    "error",
    "A bundle field is missing, unknown or has the wrong form.",
  ),
  rule(
    "source-field",
    "format",
    "error",
    "A keelson-source.json field is missing, unknown or has the wrong form.",
  ),
  rule(
    "catalog-index-field",
    "format",
    "error",
    "A catalog.json field is missing or has the wrong form; an unknown field is a warning.",
  ),
  rule("name-invalid", "format", "error", "A name breaks the naming rule."),
  rule(
    "dependency-name",
    "format",
    "error",
    "requires or suggests names another source's namespace.",
  ),
  rule(
    "bundle-pack-name",
    "format",
    "error",
    "A bundle names a pack that is not a bare name.",
  ),
  rule(
    "mcp-env-value",
    "format",
    "error",
    "An MCP entry's env holds a value, not a variable name.",
  ),
  // Structure
  rule(
    "listed-file-missing",
    "structure",
    "error",
    "A file or folder the manifest lists does not exist.",
  ),
  rule(
    "unlisted-file",
    "structure",
    "error",
    "A file in the pack is not listed in the manifest.",
  ),
  rule("symlink", "structure", "error", "The pack contains a symbolic link."),
  rule(
    "skill-name",
    "structure",
    "error",
    "A skill's frontmatter name differs from its folder.",
  ),
  rule(
    "skill-frontmatter",
    "structure",
    "error",
    "A skill's frontmatter is broken, incomplete or has an unknown field.",
  ),
  rule(
    "rule-frontmatter",
    "structure",
    "error",
    "A rule's frontmatter is broken, incomplete or has an unknown field.",
  ),
  rule(
    "manual-marker",
    "structure",
    "error",
    "A skill's per-agent manual markers disagree with the manifest.",
  ),
  rule(
    "script-import",
    "structure",
    "error",
    "A hook or check imports something other than node:*.",
  ),
  rule(
    "origin-license-file",
    "structure",
    "error",
    "An adapted pack lacks the upstream license or NOTICE file.",
  ),
  rule(
    "origin-file-name",
    "structure",
    "error",
    "origin names pack.json, README.md or NOTICE.md, which a pack never installs.",
  ),
  rule(
    "file-path-invalid",
    "structure",
    "error",
    "A file the pack installs has a character other than letters, digits, ., _, - and / in its path.",
  ),
  rule(
    "script-compatibility",
    "structure",
    "warning",
    "A non-Node script in a skill is not named in compatibility.",
  ),
  rule(
    "secret",
    "structure",
    "error",
    "Something in the pack looks like a secret.",
    true,
  ),
  // Size and context cost
  rule(
    "skill-description-length",
    "size",
    "error",
    "A skill description is long (warning) or over the format's limit (error).",
  ),
  rule(
    "skill-body-size",
    "size",
    "error",
    "A SKILL.md body is long (warning) or very long (error).",
  ),
  rule(
    "always-rule-size",
    "size",
    "error",
    "A rule with always: true is long (warning) or very long (error).",
  ),
  rule(
    "file-size",
    "size",
    "error",
    "A file is large (warning) or very large (error).",
  ),
  rule(
    "pack-size",
    "size",
    "error",
    "The pack is large (warning) or very large (error).",
  ),
  // Generic content
  rule(
    "stated-command",
    "generic",
    "error",
    "A skill or rule states a command that a fact covers.",
    true,
  ),
  rule(
    "stack-name",
    "generic",
    "warning",
    "A skill or rule names a stack or tool the pack's stack field does not list.",
    true,
  ),
  rule(
    "product-name",
    "generic",
    "warning",
    "A skill or rule names a company or product.",
    true,
  ),
  rule(
    "fact-unknown",
    "generic",
    "error",
    "The text names a short fact that is not in keelson's fixed set.",
    true,
  ),
  rule(
    "fact-unlisted",
    "generic",
    "error",
    "The text names a fact missing from facts.requires or facts.reads.",
    true,
  ),
  rule(
    "fact-unused",
    "generic",
    "error",
    "The manifest lists a fact that nothing in the pack names.",
  ),
  // Triggers and links
  rule(
    "trigger-overlap",
    "links",
    "warning",
    "Two auto skills have near-identical descriptions (error with --strict unless acknowledged).",
  ),
  rule(
    "link-unresolved",
    "links",
    "error",
    "A relative link does not resolve.",
  ),
  rule(
    "link-not-a-dependency",
    "links",
    "error",
    "A link points into a pack that is neither required nor suggested.",
  ),
  rule(
    "link-unconditional",
    "links",
    "warning",
    "A link into a suggested pack sits in a sentence that is not conditional.",
  ),
  rule(
    "link-unchecked",
    "links",
    "warning",
    "A link into another pack cannot be checked from here.",
  ),
  // Across a source
  rule(
    "name-collision",
    "source",
    "error",
    "Two packs, or a pack and a bundle, share a name.",
  ),
  rule(
    "bundle-pack-missing",
    "source",
    "error",
    "A bundle lists a pack that is not in the source.",
  ),
  rule("bundle-nested", "source", "error", "A bundle lists another bundle."),
  rule(
    "dependency-missing",
    "source",
    "error",
    "requires or suggests names a pack that is not in the source.",
  ),
  rule(
    "catalog-index-pack",
    "source",
    "error",
    "A pack has no entry in catalog.json, or an entry names no pack of the source.",
  ),
  rule(
    "catalog-index-term",
    "source",
    "error",
    "A catalog.json entry names a category or role that is not in its lists.",
  ),
  // Exemptions
  rule(
    "exemption-invalid",
    "exemptions",
    "warning",
    "A keelson-ignore comment is malformed or names a rule that cannot be exempted.",
  ),
  rule(
    "exemption-unused",
    "exemptions",
    "warning",
    "A keelson-ignore comment exempts nothing.",
  ),
  // Versions: checked by `keelson release` against the source's tags, and
  // when a tag is fetched, not by `keelson validate <path>` (ADR 0048).
  rule(
    "version-not-raised",
    "versions",
    "error",
    "Content changed and the version did not.",
  ),
  rule(
    "major-not-raised",
    "versions",
    "error",
    "A change that needs a major version has no major bump.",
  ),
  rule(
    "version-tag-mismatch",
    "versions",
    "error",
    "The manifest's version differs from its tag's.",
  ),
];

export const RULES_BY_ID: ReadonlyMap<string, RuleInfo> = new Map(
  RULES.map((info) => [info.id, info]),
);
