// Checks on one pack's own files: structure, frontmatter, markers, scripts,
// origin files, secrets, size and context cost (docs/spec/validator.md).

import { builtinModules } from "node:module";
import { extname } from "node:path";
import { parse as parseYaml } from "yaml";
import { parseFrontmatter, type Frontmatter } from "../formats/frontmatter.ts";
import type { Manifest } from "../formats/manifest.ts";
import { PLAIN_PATH, PLAIN_PATH_HINT } from "../formats/primitives.ts";
import type { Finding, Report } from "./finding.ts";
import {
  estimateTokens,
  LIMITS,
  NODE_SCRIPTS,
  NON_NODE_SCRIPTS,
  SECRET_PATTERNS,
  TEXT_EXTENSIONS,
} from "./heuristics.ts";
import { findImports } from "./js-imports.ts";
import {
  IMPLICIT_FILES,
  installedFiles,
  isListedFile,
} from "./listed-files.ts";
import { packFilePath, type LoadedPack } from "./load.ts";
import { splitLines } from "./text.ts";

/** Frontmatter fields of the Agent Skills format, plus known per-agent markers. */
export const SKILL_FIELDS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
  // Claude Code and Cursor's manual marker.
  "disable-model-invocation",
]);

const RULE_FIELDS = new Set(["description", "applies-to", "always"]);

export interface ParsedSkill {
  readonly name: string;
  readonly invocation: "auto" | "manual";
  readonly overlaps: readonly string[];
  /** Path of SKILL.md relative to the validated folder. */
  readonly file: string;
  readonly frontmatter?: Frontmatter;
}

export interface PackCheckResult {
  readonly skills: readonly ParsedSkill[];
  /** Tokens this pack puts in every session: auto skills' names and descriptions, plus always rules. */
  readonly passiveTokens: number;
}

function isBinary(bytes: Uint8Array): boolean {
  return bytes.includes(0);
}

function kb(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

/** Checks that need no valid manifest: symlinks, secrets and sizes. */
export function checkPackFiles(pack: LoadedPack, report: Report): void {
  const file = (path: string): string => packFilePath(pack, path);
  for (const path of pack.symlinks) {
    report({
      rule: "symlink",
      severity: "error",
      file: file(path),
      line: 1,
      message: `${path} is a symbolic link; packs hold real files only.`,
      fix: "Replace the link with the file it points to, inside the pack.",
    });
  }

  let total = 0;
  for (const entry of pack.files.values()) {
    total += entry.bytes.length;
    const size = entry.bytes.length;
    if (size > LIMITS.fileBytesWarn) {
      const error = size > LIMITS.fileBytesError;
      report({
        rule: "file-size",
        severity: error ? "error" : "warning",
        file: file(entry.path),
        line: 1,
        message: `${entry.path} is ${kb(size)}; the ${error ? "limit is 1 MB" : "warning threshold is 256 KB"}.`,
        fix: "Split the file, shorten it, or move large reference material out of the pack.",
      });
    }
    if (
      isBinary(entry.bytes) ||
      !TEXT_EXTENSIONS.has(extname(entry.path).toLowerCase())
    )
      continue;
    splitLines(entry.bytes.toString("utf8")).forEach((line, index) => {
      for (const { label, pattern } of SECRET_PATTERNS) {
        if (!pattern.test(line)) continue;
        report({
          rule: "secret",
          severity: "error",
          file: file(entry.path),
          line: index + 1,
          message: `This line looks like it holds ${label}.`,
          fix: "Remove the secret and rotate it; pass secrets through environment variables named in the project.",
        });
        break;
      }
    });
  }
  if (total > LIMITS.packBytesWarn) {
    const error = total > LIMITS.packBytesError;
    report({
      rule: "pack-size",
      severity: error ? "error" : "warning",
      file: file("pack.json"),
      line: 1,
      message: `The pack is ${kb(total)} in all; the ${error ? "limit is 5 MB" : "warning threshold is 1 MB"}.`,
      fix: "Split the pack into smaller packs, or remove large files.",
    });
  }
}

/** Checks that read the manifest. Only called when the manifest is valid. */
export function checkPackContent(
  pack: LoadedPack,
  manifest: Manifest,
  report: Report,
): PackCheckResult {
  const doc = pack.manifest;
  const file = (path: string): string => packFilePath(pack, path);
  const exists = (path: string): boolean => pack.files.has(path);
  const missing = (pointer: string, path: string, what: string): Finding => ({
    rule: "listed-file-missing",
    severity: "error",
    file: doc.file,
    line: doc.lineOf(pointer),
    message: `The manifest lists ${what} ${path}, which does not exist.`,
    fix: `Add ${path}, or remove it from the manifest.`,
  });

  // Listed paths must exist.
  (manifest.skills ?? []).forEach((skill, i) => {
    const dir = `skills/${skill.name}`;
    if (!pack.folders.has(dir))
      report(missing(`/skills/${i}/name`, `${dir}/`, "the skill folder"));
    else if (!exists(`${dir}/SKILL.md`))
      report(missing(`/skills/${i}/name`, `${dir}/SKILL.md`, "the skill file"));
  });
  (manifest.rules ?? []).forEach((path, i) => {
    if (!exists(path)) report(missing(`/rules/${i}`, path, "the rule"));
  });
  (manifest.hooks ?? []).forEach((hook, i) => {
    if (!exists(hook.module))
      report(missing(`/hooks/${i}/module`, hook.module, "the hook module"));
  });
  (manifest.checks ?? []).forEach((check, i) => {
    if (!exists(check.script))
      report(missing(`/checks/${i}/script`, check.script, "the check script"));
  });

  // Origin: the upstream license, and NOTICE for Apache 2.0.
  const origin = manifest.origin;
  if (origin !== undefined) {
    if (!exists(origin.licenseFile)) {
      report({
        rule: "origin-license-file",
        severity: "error",
        file: doc.file,
        line: doc.lineOf("/origin/licenseFile"),
        message: `origin.licenseFile names ${origin.licenseFile}, which does not exist.`,
        fix: "Add the upstream license text at that path.",
      });
    }
    for (const key of ["licenseFile", "noticeFile"] as const) {
      const path = origin[key];
      if (path === undefined || !IMPLICIT_FILES.has(path)) continue;
      report({
        rule: "origin-file-name",
        severity: "error",
        file: doc.file,
        line: doc.lineOf(`/origin/${key}`),
        message: `origin.${key} names ${path}, which a pack never installs, so the upstream text would not reach the repository.`,
        fix: `Rename the file to a name such as UPSTREAM-${key === "licenseFile" ? "LICENSE" : "NOTICE"} and name that in origin.${key}.`,
      });
    }
    const apache = /(?:^|[\s(])Apache-2\.0(?:$|[\s)])/.test(origin.license);
    if (origin.noticeFile !== undefined) {
      if (!exists(origin.noticeFile)) {
        report({
          rule: "origin-license-file",
          severity: "error",
          file: doc.file,
          line: doc.lineOf("/origin/noticeFile"),
          message: `origin.noticeFile names ${origin.noticeFile}, which does not exist.`,
          fix: "Add the upstream NOTICE file at that path.",
        });
      }
    } else if (apache) {
      report({
        rule: "origin-license-file",
        severity: "error",
        file: doc.file,
        line: doc.lineOf("/origin"),
        message:
          "The upstream license is Apache-2.0, but origin names no NOTICE file.",
        fix: "Add the upstream NOTICE file to the pack and name it in origin.noticeFile.",
      });
    }
  }

  // Every other file must be listed.
  for (const path of pack.files.keys()) {
    if (IMPLICIT_FILES.has(path) || isListedFile(manifest, path)) continue;
    const parts = path.split("/");
    const unlistedSkill = parts[0] === "skills" && parts.length > 2;
    report({
      rule: "unlisted-file",
      severity: "error",
      file: file(path),
      line: 1,
      message: unlistedSkill
        ? `${path} is in skills/${parts[1] ?? ""}/, which the manifest's skills do not list.`
        : `${path} is not listed in the manifest.`,
      fix: unlistedSkill
        ? `Add { "name": "${parts[1] ?? ""}", "invocation": "auto" or "manual" } to skills, or remove the folder.`
        : "List the file in the manifest (skills, rules, hooks, checks or origin), or remove it.",
    });
  }

  // Every installed file has a plain path (ADR 0042).
  for (const path of installedFiles(manifest, pack.files).keys()) {
    if (PLAIN_PATH.test(path)) continue;
    report({
      rule: "file-path-invalid",
      severity: "error",
      file: file(path),
      line: 1,
      message: `The path ${JSON.stringify(path)} has a character other than ${PLAIN_PATH_HINT}, so keelson cannot write it plainly in .gitattributes.`,
      fix: "Rename the file or folder to use only those characters.",
    });
  }

  // Hooks and checks import only node:*.
  const scripts = [
    ...(manifest.hooks ?? []).map((hook) => hook.module),
    ...(manifest.checks ?? []).map((check) => check.script),
  ];
  for (const path of scripts) {
    const entry = pack.files.get(path);
    if (entry === undefined) continue;
    for (const ref of findImports(entry.bytes.toString("utf8"))) {
      if (ref.specifier?.startsWith("node:") === true) continue;
      report({
        rule: "script-import",
        severity: "error",
        file: file(path),
        line: ref.line,
        message:
          ref.specifier === null
            ? `${path} imports a module named at run time, which cannot be checked.`
            : `${path} imports "${ref.specifier}"; hooks and checks may import only node:* modules.`,
        fix:
          ref.specifier !== null && builtinModules.includes(ref.specifier)
            ? `Write "node:${ref.specifier}"; built-in modules are imported with the node: prefix.`
            : "Remove the import and inline the code; hooks and checks are single dependency-free files.",
      });
    }
  }

  // Skills.
  const skills: ParsedSkill[] = [];
  let passiveTokens = 0;
  for (const entry of manifest.skills ?? []) {
    const dir = `skills/${entry.name}`;
    const skillFile = `${dir}/SKILL.md`;
    const bytes = pack.files.get(skillFile)?.bytes;
    const base = {
      name: entry.name,
      invocation: entry.invocation,
      overlaps: entry.overlaps ?? [],
      file: file(skillFile),
    };
    if (bytes === undefined) {
      skills.push(base);
      continue;
    }
    const frontmatter = checkSkill(
      pack,
      entry,
      skillFile,
      bytes.toString("utf8"),
      report,
    );
    skills.push(frontmatter === undefined ? base : { ...base, frontmatter });
    if (entry.invocation === "auto" && frontmatter !== undefined)
      passiveTokens += skillPassiveTokens(entry.name, frontmatter);
    checkSkillScripts(pack, dir, frontmatter, report);
  }

  // Rules.
  for (const path of manifest.rules ?? []) {
    const bytes = pack.files.get(path)?.bytes;
    if (bytes === undefined) continue;
    const always = checkRule(pack, path, bytes, report);
    if (always) passiveTokens += rulePassiveTokens(bytes);
  }

  return { skills, passiveTokens };
}

/**
 * The estimated tokens an `auto` skill puts in every session: its name and
 * its frontmatter's description (docs/spec/validator.md, "Passive cost").
 */
export function skillPassiveTokens(
  name: string,
  frontmatter: Frontmatter,
): number {
  const description = frontmatter.data.description;
  return estimateTokens(
    Buffer.byteLength(name) +
      (typeof description === "string" ? Buffer.byteLength(description) : 0),
  );
}

/**
 * The estimated tokens an `always` rule puts in every session: the whole
 * file (docs/spec/validator.md, "Passive cost").
 */
export function rulePassiveTokens(bytes: Uint8Array): number {
  return estimateTokens(bytes.length);
}

function checkSkill(
  pack: LoadedPack,
  entry: { readonly name: string; readonly invocation: "auto" | "manual" },
  skillFile: string,
  text: string,
  report: Report,
): Frontmatter | undefined {
  const file = packFilePath(pack, skillFile);
  const result = parseFrontmatter(text);
  if (!result.ok) {
    report({
      rule: "skill-frontmatter",
      severity: "error",
      file,
      line: result.line,
      message: result.message,
      fix: "Start SKILL.md with a YAML block between --- lines holding at least name and description.",
    });
    return undefined;
  }
  const fm = result.frontmatter;
  const lineOf = (key: string): number => fm.keyLines.get(key) ?? 1;
  const problem = (key: string, message: string, fix: string): void => {
    report({
      rule: "skill-frontmatter",
      severity: "error",
      file,
      line: lineOf(key),
      message,
      fix,
    });
  };

  for (const key of Object.keys(fm.data)) {
    if (!SKILL_FIELDS.has(key)) {
      problem(
        key,
        `The frontmatter field "${key}" is not in the Agent Skills format or a known agent marker.`,
        `Remove "${key}"; allowed fields are ${[...SKILL_FIELDS].join(", ")}.`,
      );
    }
  }

  const name = fm.data.name;
  if (typeof name !== "string" || name.trim() === "") {
    problem("name", "The frontmatter has no name.", `Add name: ${entry.name}.`);
  } else if (name !== entry.name) {
    report({
      rule: "skill-name",
      severity: "error",
      file,
      line: lineOf("name"),
      message: `The skill's name is "${name}", but its folder is skills/${entry.name}.`,
      fix: `Set name to ${entry.name}, or rename the folder and the manifest entry to match.`,
    });
  }

  const description = fm.data.description;
  if (typeof description !== "string" || description.trim() === "") {
    problem(
      "description",
      "The frontmatter has no description.",
      "Add a description saying what the skill does and when to use it.",
    );
  } else {
    // Characters, not UTF-16 units, as the Agent Skills format counts them.
    const length = Array.from(description).length;
    if (length > LIMITS.descriptionWarn) {
      const error = length > LIMITS.descriptionError;
      report({
        rule: "skill-description-length",
        severity: error ? "error" : "warning",
        file,
        line: lineOf("description"),
        message: error
          ? `The description has ${length} characters; the Agent Skills format allows 1024.`
          : `The description has ${length} characters; descriptions over 350 characters cost context in every session.`,
        fix: "Shorten the description to what the skill does and when to use it.",
      });
    }
  }

  for (const key of ["license", "compatibility"] as const) {
    if (key in fm.data && typeof fm.data[key] !== "string") {
      problem(
        key,
        `The frontmatter field "${key}" must be a string.`,
        `Write ${key} as one line of text.`,
      );
    }
  }
  if (
    "metadata" in fm.data &&
    (typeof fm.data.metadata !== "object" ||
      fm.data.metadata === null ||
      Array.isArray(fm.data.metadata))
  ) {
    problem(
      "metadata",
      'The frontmatter field "metadata" must be a mapping.',
      "Write metadata as key: value pairs.",
    );
  }
  const tools = fm.data["allowed-tools"];
  if (
    tools !== undefined &&
    typeof tools !== "string" &&
    !(Array.isArray(tools) && tools.every((t) => typeof t === "string"))
  ) {
    problem(
      "allowed-tools",
      'The frontmatter field "allowed-tools" must be a string or a list of strings.',
      "List the tools as text.",
    );
  }
  const disable = fm.data["disable-model-invocation"];
  if (disable !== undefined && typeof disable !== "boolean") {
    problem(
      "disable-model-invocation",
      '"disable-model-invocation" must be true or false.',
      "Set it to true for a manual skill, or remove it.",
    );
  }

  checkMarkers(pack, entry, skillFile, fm, report);

  // Body size.
  const bodyBytes = Buffer.byteLength(fm.body);
  const bodyLines = splitLines(fm.body.replace(/\n$/, "")).length;
  const tokens = estimateTokens(bodyBytes);
  if (tokens > LIMITS.skillBodyTokensError) {
    report({
      rule: "skill-body-size",
      severity: "error",
      file,
      line: fm.bodyLine,
      message: `The SKILL.md body is about ${tokens} tokens (estimate); the limit is about 10,000.`,
      fix: "Move detail into reference files next to SKILL.md that the skill links to.",
    });
  } else if (
    tokens > LIMITS.skillBodyTokensWarn ||
    bodyLines > LIMITS.skillBodyLinesWarn
  ) {
    report({
      rule: "skill-body-size",
      severity: "warning",
      file,
      line: fm.bodyLine,
      message: `The SKILL.md body is ${bodyLines} lines, about ${tokens} tokens (estimate); the warning thresholds are 500 lines and about 5,000 tokens.`,
      fix: "Move detail into reference files next to SKILL.md that the skill links to.",
    });
  }
  return fm;
}

/** The manual markers (ADR 0034): Claude Code and Cursor, OpenCode, Codex. */
function checkMarkers(
  pack: LoadedPack,
  entry: { readonly name: string; readonly invocation: "auto" | "manual" },
  skillFile: string,
  fm: Frontmatter,
  report: Report,
): void {
  const file = packFilePath(pack, skillFile);
  const manual = entry.invocation === "manual";
  const regenerate = "Regenerate the markers from the manifest's invocation.";
  const disagree = (line: number, message: string, reportFile = file): void => {
    report({
      rule: "manual-marker",
      severity: "error",
      file: reportFile,
      line,
      message,
      fix: regenerate,
    });
  };

  const disable = fm.data["disable-model-invocation"];
  if (manual && disable !== true) {
    disagree(
      fm.keyLines.get("disable-model-invocation") ?? 1,
      'The manifest says manual, but SKILL.md lacks "disable-model-invocation: true" (Claude Code, Cursor).',
    );
  } else if (!manual && disable === true) {
    disagree(
      fm.keyLines.get("disable-model-invocation") ?? 1,
      'The manifest says auto, but SKILL.md has "disable-model-invocation: true".',
    );
  }

  const metadata = fm.data.metadata;
  const autoinvoke =
    typeof metadata === "object" && metadata !== null
      ? (metadata as Record<string, unknown>)["opencode/autoinvoke"]
      : undefined;
  const metadataLine = fm.keyLines.get("metadata") ?? 1;
  if (manual && autoinvoke !== false) {
    disagree(
      metadataLine,
      'The manifest says manual, but SKILL.md lacks "opencode/autoinvoke: false" under metadata (OpenCode).',
    );
  } else if (!manual && autoinvoke === false) {
    disagree(
      metadataLine,
      'The manifest says auto, but SKILL.md has "opencode/autoinvoke: false" under metadata.',
    );
  }

  const yamlPath = `skills/${entry.name}/agents/openai.yaml`;
  const yamlFile = pack.files.get(yamlPath);
  let allow: unknown;
  if (yamlFile !== undefined) {
    let parsed: unknown;
    try {
      parsed = parseYaml(yamlFile.bytes.toString("utf8"));
    } catch {
      parsed = undefined;
    }
    if (!isMapLike(parsed)) {
      disagree(
        1,
        `${yamlPath} is not a YAML mapping.`,
        packFilePath(pack, yamlPath),
      );
      return;
    }
    const policy = parsed.policy;
    allow = isMapLike(policy) ? policy.allow_implicit_invocation : undefined;
  }
  if (manual && allow !== false) {
    disagree(
      1,
      `The manifest says manual, but ${yamlPath} does not set policy.allow_implicit_invocation: false (Codex).`,
      packFilePath(pack, yamlFile === undefined ? skillFile : yamlPath),
    );
  } else if (!manual && allow === false) {
    disagree(
      1,
      `The manifest says auto, but ${yamlPath} sets policy.allow_implicit_invocation: false.`,
      packFilePath(pack, yamlPath),
    );
  }
}

function isMapLike(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The interpreter a `#!` line names, without its version: `python` for
 * `#!/usr/bin/env python3`, `sh` for `#!/bin/sh`.
 */
export function shebangInterpreter(bytes: Uint8Array): string | undefined {
  const first =
    Buffer.from(bytes.subarray(0, 200)).toString("utf8").split(/\r?\n/, 1)[0] ??
    "";
  if (!first.startsWith("#!")) return undefined;
  const words = first.slice(2).trim().split(/\s+/);
  let program = words[0]?.split("/").at(-1) ?? "";
  if (program === "env") {
    program = words.slice(1).find((word) => !word.startsWith("-")) ?? "";
  }
  const name = program.toLowerCase().replace(/[\d.]+$/, "");
  return name === "" ? undefined : name;
}

/**
 * The language of a script file, by its extension, or by its `#!` line when
 * it has no extension: `["node"]` for a Node script, the names that count as
 * naming a non-Node language in a skill's `compatibility` field (the first is
 * the language's own name), or undefined when the file is not a script. The
 * validator's `script-compatibility` rule and script consent at install both
 * detect scripts with it.
 */
export function scriptLanguages(
  path: string,
  bytes: Uint8Array,
): readonly string[] | undefined {
  const extension = extname(path).toLowerCase();
  if (NODE_SCRIPTS.has(extension)) return ["node"];
  const languages = NON_NODE_SCRIPTS[extension];
  if (languages !== undefined) return languages;
  if (extension !== "" || isBinary(bytes)) return undefined;
  const interpreter = shebangInterpreter(bytes);
  if (interpreter === undefined) return undefined;
  if (interpreter === "node") return ["node"];
  return NON_NODE_SCRIPTS[`.${interpreter}`] ?? [interpreter];
}

/** Scripts inside a skill folder that are not Node must be named in compatibility. */
function checkSkillScripts(
  pack: LoadedPack,
  dir: string,
  fm: Frontmatter | undefined,
  report: Report,
): void {
  const compatibility =
    typeof fm?.data.compatibility === "string"
      ? fm.data.compatibility.toLowerCase()
      : "";
  for (const [path, entry] of pack.files) {
    if (!path.startsWith(`${dir}/`)) continue;
    const languages = scriptLanguages(path, entry.bytes);
    if (languages === undefined || languages[0] === "node") continue;
    const named = languages.some((language) =>
      new RegExp(`\\b${language}\\b`).test(compatibility),
    );
    if (named) continue;
    report({
      rule: "script-compatibility",
      severity: "warning",
      file: packFilePath(pack, path),
      line: 1,
      message: `${path} is a ${languages[0] ?? "non-Node"} script, and the skill's compatibility field does not name it.`,
      fix: `Name ${languages[0] ?? "the language"} in the skill's compatibility field, for example "Requires ${languages[0] ?? "it"}".`,
    });
  }
}

/** Checks a rule's frontmatter and size. Returns whether it is an always rule. */
function checkRule(
  pack: LoadedPack,
  path: string,
  bytes: Buffer,
  report: Report,
): boolean {
  const file = packFilePath(pack, path);
  const fix =
    'Give the rule a frontmatter with a one-line description and either applies-to: ["<pattern>"] or always: true.';
  const result = parseFrontmatter(bytes.toString("utf8"));
  if (!result.ok) {
    report({
      rule: "rule-frontmatter",
      severity: "error",
      file,
      line: result.line,
      message: result.message,
      fix,
    });
    return false;
  }
  const fm = result.frontmatter;
  const problem = (key: string, message: string, keyFix = fix): void => {
    report({
      rule: "rule-frontmatter",
      severity: "error",
      file,
      line: fm.keyLines.get(key) ?? 1,
      message,
      fix: keyFix,
    });
  };
  for (const key of Object.keys(fm.data)) {
    if (!RULE_FIELDS.has(key)) {
      problem(
        key,
        `The rule frontmatter field "${key}" is not known.`,
        `Remove "${key}"; rules have description, applies-to and always.`,
      );
    }
  }
  const description = fm.data.description;
  if (
    typeof description !== "string" ||
    description.trim() === "" ||
    /[\r\n]/.test(description.trim())
  ) {
    problem(
      "description",
      "The rule needs a one-line description saying what it covers and when to read it.",
    );
  }
  const appliesTo = fm.data["applies-to"];
  const always = fm.data.always;
  const hasApplies = appliesTo !== undefined;
  const hasAlways = always !== undefined;
  if (hasApplies && hasAlways) {
    problem(
      "always",
      "The rule has both applies-to and always; it needs exactly one.",
    );
  } else if (!hasApplies && !hasAlways) {
    problem(
      "description",
      "The rule has neither applies-to nor always; it needs exactly one.",
    );
  } else if (
    hasApplies &&
    !(
      Array.isArray(appliesTo) &&
      appliesTo.length > 0 &&
      appliesTo.every((p) => typeof p === "string" && p.trim() !== "")
    )
  ) {
    problem(
      "applies-to",
      "applies-to must be a non-empty list of file patterns.",
    );
  } else if (hasAlways && always !== true) {
    problem(
      "always",
      "always must be true; use applies-to for a rule that applies to some files.",
    );
  }

  if (always !== true) return false;
  const tokens = estimateTokens(bytes.length);
  if (tokens > LIMITS.alwaysRuleTokensWarn) {
    const error = tokens > LIMITS.alwaysRuleTokensError;
    report({
      rule: "always-rule-size",
      severity: error ? "error" : "warning",
      file,
      line: 1,
      message: `This always rule is about ${tokens} tokens (estimate) in every session; the ${error ? "limit is about 2,000" : "warning threshold is about 800"}.`,
      fix: "Shorten the rule, or scope it with applies-to so it loads only for matching files.",
    });
  }
  return true;
}
