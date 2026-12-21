// `keelson validate <path>`: the static checks on a pack or a whole source
// (docs/spec/validator.md, ADR 0034).

import { extname } from "node:path";
import type { Bundle } from "../formats/bundle.ts";
import { catalogPackIssues, type CatalogIndex } from "../formats/catalog.ts";
import type { LocatedIssue } from "../formats/document.ts";
import type { Manifest } from "../formats/manifest.ts";
import { checkContent, type Neighbours } from "./content-checks.ts";
import type { Finding } from "./finding.ts";
import { OVERLAP_THRESHOLD, STOPWORDS, TEXT_EXTENSIONS } from "./heuristics.ts";
import {
  loadTarget,
  packFilePath,
  type LoadedDocument,
  type LoadedPack,
  type Target,
} from "./load.ts";
import {
  checkPackContent,
  checkPackFiles,
  type ParsedSkill,
} from "./pack-checks.ts";
import { RULES_BY_ID } from "./rules.ts";
import { findExemptions, jaccard, words, type Exemption } from "./text.ts";

export type { Finding } from "./finding.ts";
export { TargetError } from "./load.ts";

export interface ValidateOptions {
  /** Make unacknowledged trigger overlap an error, as the catalog's CI does. */
  readonly strict?: boolean;
}

export interface PackSummary {
  readonly name: string;
  /** The pack folder relative to the validated folder ("" for a single pack). */
  readonly path: string;
  /** Estimated tokens the pack puts in every session. */
  readonly passiveTokens: number;
}

export interface ValidationResult {
  readonly kind: "pack" | "source";
  readonly findings: readonly Finding[];
  readonly errors: number;
  readonly warnings: number;
  /** Findings removed by keelson-ignore comments. */
  readonly exemptions: number;
  readonly packs: readonly PackSummary[];
}

function issueFindings(
  doc: LoadedDocument,
  issues: readonly LocatedIssue[],
): Finding[] {
  return issues.map((issue) => ({
    rule: issue.rule,
    severity: issue.severity,
    file: doc.file,
    line: issue.line,
    message: issue.message,
    fix: issue.fix,
  }));
}

function manifestOf(pack: LoadedPack): Manifest | undefined {
  return pack.manifest.valid ? (pack.manifest.value as Manifest) : undefined;
}

/**
 * Validates the pack or source folder at `path` for a CLI at `cliVersion`:
 * a manifest or bundle that needs a newer keelson reports `min-keelson`
 * and nothing else (ADR 0103). Throws a TargetError when `path` is neither
 * a pack nor a source.
 */
export function validatePath(
  path: string,
  cliVersion: string,
  options: ValidateOptions = {},
): ValidationResult {
  return validateTarget(loadTarget(path, cliVersion), options);
}

export function validateTarget(
  target: Target,
  options: ValidateOptions = {},
): ValidationResult {
  const findings: Finding[] = [];
  const report = (finding: Finding): void => {
    findings.push(finding);
  };

  if (target.sourceFile !== undefined)
    findings.push(
      ...issueFindings(target.sourceFile, target.sourceFile.issues),
    );
  for (const folder of target.strayFolders) {
    const bundle = folder.split("/").at(-2) === "bundles";
    report({
      rule: bundle ? "bundle-field" : "manifest-field",
      severity: "error",
      file: folder,
      line: 1,
      message: `${folder} has no ${bundle ? "bundle.json" : "pack.json"}.`,
      fix: `Add a ${bundle ? "bundle.json" : "pack.json"}, or remove the folder.`,
    });
  }

  // Which pack owns each skill and rule name, for cross-pack links.
  const owners = new Map<string, LoadedPack>();
  const packNames = new Set<string>();
  for (const pack of target.packs) {
    const manifest = manifestOf(pack);
    if (manifest === undefined) continue;
    packNames.add(manifest.name);
    for (const skill of manifest.skills ?? [])
      owners.set(`skills/${skill.name}`, pack);
    for (const rule of manifest.rules ?? [])
      owners.set(`rules/${rule.replace(/^rules\/|\.md$/g, "")}`, pack);
  }
  const neighbours: Neighbours = {
    wholeSource: target.kind === "source",
    packNames,
    owner: (kind, name) => owners.get(`${kind}/${name}`),
  };

  const summaries: PackSummary[] = [];
  const allSkills: ParsedSkill[] = [];
  for (const pack of target.packs) {
    findings.push(...issueFindings(pack.manifest, pack.manifest.issues));
    // A pack for a newer keelson is not checked further (ADR 0103).
    if (pack.manifest.issues.some((issue) => issue.rule === "min-keelson"))
      continue;
    checkPackFiles(pack, report);
    const manifest = manifestOf(pack);
    if (manifest === undefined) continue;
    const { skills, passiveTokens } = checkPackContent(pack, manifest, report);
    checkContent(pack, manifest, neighbours, report);
    allSkills.push(...skills);
    summaries.push({ name: manifest.name, path: pack.rel, passiveTokens });
  }

  checkOverlap(allSkills, options.strict === true, report);
  if (target.kind === "source") checkSource(target, report);

  const { kept, exempted } = applyExemptions(target, findings);
  kept.sort(
    (a, b) =>
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      a.line - b.line ||
      (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0),
  );
  return {
    kind: target.kind,
    findings: kept,
    errors: kept.filter((f) => f.severity === "error").length,
    warnings: kept.filter((f) => f.severity === "warning").length,
    exemptions: exempted,
    packs: summaries,
  };
}

/** Two auto skills whose descriptions share most of their words. */
function checkOverlap(
  skills: readonly ParsedSkill[],
  strict: boolean,
  report: (f: Finding) => void,
): void {
  const auto = skills
    .filter(
      (skill) =>
        skill.invocation === "auto" &&
        typeof skill.frontmatter?.data.description === "string",
    )
    .map((skill) => ({
      skill,
      words: words(skill.frontmatter?.data.description as string, STOPWORDS),
    }));
  for (let i = 0; i < auto.length; i++) {
    for (let j = i + 1; j < auto.length; j++) {
      const a = auto[i];
      const b = auto[j];
      if (a === undefined || b === undefined) continue;
      const similarity = jaccard(a.words, b.words);
      if (similarity < OVERLAP_THRESHOLD) continue;
      const aAcks = a.skill.overlaps.includes(b.skill.name);
      const bAcks = b.skill.overlaps.includes(a.skill.name);
      if (aAcks && bAcks) continue;
      const percent = Math.round(similarity * 100);
      const acknowledged =
        aAcks || bAcks
          ? ` Only ${aAcks ? a.skill.name : b.skill.name} acknowledges the overlap.`
          : "";
      report({
        rule: "trigger-overlap",
        severity: strict ? "error" : "warning",
        file: b.skill.file,
        line: b.skill.frontmatter?.keyLines.get("description") ?? 1,
        message: `The auto skills ${a.skill.name} and ${b.skill.name} have descriptions that share ${percent}% of their words, so both may fire on the same request.${acknowledged}`,
        fix: `Narrow one description, or add each skill to the other's overlaps in the manifests.`,
      });
    }
  }
}

/** Checks across a source: names, bundles and dependencies. */
function checkSource(target: Target, report: (f: Finding) => void): void {
  const packs = new Map<string, LoadedPack>();
  for (const pack of target.packs) {
    const manifest = manifestOf(pack);
    if (manifest === undefined) continue;
    const first = packs.get(manifest.name);
    if (first !== undefined) {
      report({
        rule: "name-collision",
        severity: "error",
        file: pack.manifest.file,
        line: pack.manifest.lineOf("/name"),
        message: `Two packs are named ${manifest.name}: ${first.rel} and ${pack.rel}.`,
        fix: "Rename one of the packs; pack names are unique within a source.",
      });
    } else {
      packs.set(manifest.name, pack);
    }
  }

  const bundleNames = new Set<string>();
  for (const bundle of target.bundles) {
    const doc = bundle.document;
    for (const finding of issueFindings(doc, doc.issues)) report(finding);
    if (!doc.valid) continue;
    const value = doc.value as Bundle;
    if (packs.has(value.name) || bundleNames.has(value.name)) {
      report({
        rule: "name-collision",
        severity: "error",
        file: doc.file,
        line: doc.lineOf("/name"),
        message: `The bundle ${value.name} has the same name as another ${packs.has(value.name) ? "pack" : "bundle"} in this source.`,
        fix: "Rename the bundle; packs and bundles share one set of names, because both are tagged the same way.",
      });
    }
    bundleNames.add(value.name);
  }

  for (const bundle of target.bundles) {
    const doc = bundle.document;
    if (!doc.valid) continue;
    const value = doc.value as Bundle;
    value.packs.forEach((name, i) => {
      if (packs.has(name)) return;
      const nested = bundleNames.has(name);
      report({
        rule: nested ? "bundle-nested" : "bundle-pack-missing",
        severity: "error",
        file: doc.file,
        line: doc.lineOf(`/packs/${i}`),
        message: nested
          ? `The bundle lists ${name}, which is a bundle; bundles cannot contain bundles.`
          : `The bundle lists ${name}, which is not a pack in this source.`,
        fix: nested
          ? `List ${name}'s packs directly instead.`
          : `Add the pack ${name} to packs/, or remove it from the bundle.`,
      });
    });
  }

  checkCatalog(target, packs, report);

  for (const pack of packs.values()) {
    const manifest = pack.manifest.value as Manifest;
    for (const field of ["requires", "suggests"] as const) {
      (manifest[field] ?? []).forEach((name, i) => {
        if (name.startsWith("official/") || packs.has(name)) return;
        report({
          rule: "dependency-missing",
          severity: "error",
          file: pack.manifest.file,
          line: pack.manifest.lineOf(`/${field}/${i}`),
          message: `${field} names ${name}, which is not a pack in this source.`,
          fix: `Add the pack ${name} to this source, write official/${name} for an official pack, or remove it.`,
        });
      });
    }
  }
}

/**
 * The catalog index's findings, when the source has one (ADR 0100): its
 * format and terms, then, when it is well formed, whether its entries and
 * the source's packs match.
 * A pack whose manifest cannot be read counts by its folder name.
 */
function checkCatalog(
  target: Target,
  packs: ReadonlyMap<string, LoadedPack>,
  report: (f: Finding) => void,
): void {
  const doc = target.catalog;
  if (doc === undefined) return;
  for (const finding of issueFindings(doc, doc.issues)) report(finding);
  const wellFormed = doc.issues.every(
    (issue) =>
      issue.severity !== "error" || issue.rule === "catalog-index-term",
  );
  if (!wellFormed) return;
  const names = new Set(packs.keys());
  for (const pack of target.packs) {
    if (manifestOf(pack) === undefined) names.add(pack.folder);
  }
  for (const issue of catalogPackIssues(doc.value as CatalogIndex, names)) {
    report({
      rule: issue.rule,
      severity: issue.severity,
      file: doc.file,
      line: doc.lineOf(issue.pointer),
      message: issue.message,
      fix: issue.fix,
    });
  }
}

/** Removes exempted findings and reports malformed and unused exemptions. */
function applyExemptions(
  target: Target,
  findings: Finding[],
): { kept: Finding[]; exempted: number } {
  const byFile = new Map<string, Exemption[]>();
  const extra: Finding[] = [];
  for (const pack of target.packs) {
    for (const entry of pack.files.values()) {
      if (
        entry.bytes.includes(0) ||
        !TEXT_EXTENSIONS.has(extname(entry.path).toLowerCase())
      )
        continue;
      const text = entry.bytes.toString("utf8");
      if (!text.includes("keelson-ignore")) continue;
      const file = packFilePath(pack, entry.path);
      const { exemptions, malformed } = findExemptions(text);
      for (const bad of malformed) {
        extra.push({
          rule: "exemption-invalid",
          severity: "warning",
          file,
          line: bad.line,
          message: `"${bad.text}" is not of the form keelson-ignore <rule-id>: <reason>.`,
          fix: "Write the rule id and a reason, as in <!-- keelson-ignore stack-name: this pack is about React -->.",
        });
      }
      const valid: Exemption[] = [];
      for (const exemption of exemptions) {
        const info = RULES_BY_ID.get(exemption.rule);
        if (info?.exemptable !== true) {
          extra.push({
            rule: "exemption-invalid",
            severity: "warning",
            file,
            line: exemption.commentLine,
            message:
              info === undefined
                ? `keelson-ignore names "${exemption.rule}", which is not a rule id.`
                : `The rule ${exemption.rule} cannot be exempted.`,
            fix: "Exempt only generic-content and secret rules (stated-command, stack-name, product-name, fact-unknown, fact-unlisted, secret).",
          });
          continue;
        }
        valid.push(exemption);
      }
      byFile.set(file, valid);
    }
  }

  const used = new Set<Exemption>();
  const kept: Finding[] = [];
  for (const finding of findings) {
    const match = byFile
      .get(finding.file)
      ?.find((e) => e.rule === finding.rule && e.line === finding.line);
    if (
      match !== undefined &&
      RULES_BY_ID.get(finding.rule)?.exemptable === true
    ) {
      used.add(match);
      continue;
    }
    kept.push(finding);
  }
  for (const [file, exemptions] of byFile) {
    for (const exemption of exemptions) {
      if (used.has(exemption)) continue;
      extra.push({
        rule: "exemption-unused",
        severity: "warning",
        file,
        line: exemption.commentLine,
        message: `This keelson-ignore for ${exemption.rule} exempts nothing on line ${exemption.line}.`,
        fix: "Remove the comment, or move it to the line before the one it should exempt.",
      });
    }
  }
  const exempted = findings.length - kept.length;
  return { kept: [...kept, ...extra], exempted };
}
