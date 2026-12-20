// Checks on the text of skills and rules: generic content, facts and links
// (docs/spec/validator.md#generic-content, #triggers-and-links; ADR 0034).

import { extname, posix } from "node:path";
import type { Manifest } from "../formats/manifest.ts";
import { SHORT_FACT_KEYS } from "../formats/primitives.ts";
import type { Report } from "./finding.ts";
import {
  COMMAND_PATTERNS,
  CONDITIONAL_WORDS,
  PRODUCT_NAME_PHRASES,
  PRODUCT_NAMES,
  STACK_NAMES,
} from "./heuristics.ts";
import { packFilePath, type LoadedPack } from "./load.ts";
import {
  codeSpans,
  markdownLines,
  markdownLinks,
  namePattern,
  sentenceAround,
  withoutComments,
  type TextLine,
} from "./text.ts";

/** Who owns a skill or rule name among the packs the validator can see. */
export interface Neighbours {
  /** True when every pack in this source is visible (validating a source). */
  readonly wholeSource: boolean;
  /** Names of the packs that are visible. */
  readonly packNames: ReadonlySet<string>;
  owner(kind: "skills" | "rules", name: string): LoadedPack | undefined;
}

const FACT_GROUP =
  /^(project|language|stack|commands|tracker)\.[A-Za-z][A-Za-z0-9]*$/;
const LONG_FACT = /^docs\.([a-z0-9]+(?:-[a-z0-9]+)*)$/;

const stackPatterns = STACK_NAMES.map((name) => ({
  name,
  pattern: namePattern(name),
}));
const productPatterns = PRODUCT_NAMES.map((name) => ({
  name,
  pattern: namePattern(name, { caseSensitive: true }),
}));
const productPhrasePatterns = PRODUCT_NAME_PHRASES.map((phrase) =>
  namePattern(phrase, { global: true }),
);

/** The line with each phrase that holds a product name blanked out. */
function withoutProductPhrases(content: string): string {
  return productPhrasePatterns.reduce(
    (text, pattern) =>
      text.replace(pattern, (match) => " ".repeat(match.length)),
    content,
  );
}

/** The Markdown files the generic-content and link checks read. */
export function contentFiles(pack: LoadedPack, manifest: Manifest): string[] {
  const out: string[] = [];
  for (const skill of manifest.skills ?? []) {
    for (const path of pack.files.keys()) {
      if (
        path.startsWith(`skills/${skill.name}/`) &&
        extname(path).toLowerCase() === ".md"
      )
        out.push(path);
    }
  }
  for (const rule of manifest.rules ?? []) {
    if (pack.files.has(rule)) out.push(rule);
  }
  return out;
}

export function checkContent(
  pack: LoadedPack,
  manifest: Manifest,
  neighbours: Neighbours,
  report: Report,
): void {
  const allowedStack = new Set(
    (manifest.stack ?? []).map((name) => name.toLowerCase()),
  );
  const requires = new Set<string>(manifest.facts?.requires ?? []);
  const reads = new Set(manifest.facts?.reads ?? []);
  const named = new Set<string>();

  for (const path of contentFiles(pack, manifest)) {
    const text = pack.files.get(path)?.bytes.toString("utf8") ?? "";
    const lines = markdownLines(text);
    const file = packFilePath(pack, path);

    // Commands, stack names and product names, line by line.
    for (const line of lines) {
      const content = withoutComments(line.text);
      const command = COMMAND_PATTERNS.map((pattern) =>
        pattern.exec(content),
      ).find((m): m is RegExpExecArray => m !== null);
      if (command !== undefined) {
        report({
          rule: "stated-command",
          severity: "error",
          file,
          line: line.number,
          message: `The text states the command "${command[0]}", which belongs in the project's facts.`,
          fix: "Name the fact instead, for example the project's test command (`commands.test`).",
        });
        continue;
      }
      for (const { name, pattern } of stackPatterns) {
        if (allowedStack.has(name) || !pattern.test(content)) continue;
        report({
          rule: "stack-name",
          severity: "warning",
          file,
          line: line.number,
          message: `The text names "${name}", which the pack's stack field does not list.`,
          fix: `Make the text generic, or add "${name}" to the manifest's stack.`,
        });
      }
      const productText = withoutProductPhrases(content);
      for (const { name, pattern } of productPatterns) {
        if (allowedStack.has(name.toLowerCase()) || !pattern.test(productText))
          continue;
        report({
          rule: "product-name",
          severity: "warning",
          file,
          line: line.number,
          message: `The text names the company or product "${name}".`,
          fix: "Remove the name, or move what is specific to a project into its project layer.",
        });
      }
    }

    // Facts named in inline code.
    for (const span of codeSpans(lines)) {
      const long = LONG_FACT.exec(span.value);
      if (long !== null) {
        const name = long[1] ?? "";
        named.add(`docs.${name}`);
        if (!reads.has(name)) {
          report({
            rule: "fact-unlisted",
            severity: "error",
            file,
            line: span.line,
            message: `The text names the long fact \`docs.${name}\`, which facts.reads does not list.`,
            fix: `Add "${name}" to facts.reads in the manifest.`,
          });
        }
        continue;
      }
      if (!FACT_GROUP.test(span.value)) continue;
      named.add(span.value);
      if (!(SHORT_FACT_KEYS as readonly string[]).includes(span.value)) {
        report({
          rule: "fact-unknown",
          severity: "error",
          file,
          line: span.line,
          message: `\`${span.value}\` is not one of keelson's short fact keys.`,
          fix: `Use a key from the fixed set (${SHORT_FACT_KEYS.join(", ")}), or a long fact as \`docs.<name>\`.`,
        });
      } else if (!requires.has(span.value) && !reads.has(span.value)) {
        report({
          rule: "fact-unlisted",
          severity: "error",
          file,
          line: span.line,
          message: `The text names the fact \`${span.value}\`, which neither facts.requires nor facts.reads lists.`,
          fix: `Add "${span.value}" to facts.requires if the pack cannot work without it, or to facts.reads if it uses it when present.`,
        });
      }
    }

    checkLinks(pack, manifest, path, lines, neighbours, report);
  }

  // Facts the manifest lists but nothing names. Hook and check scripts count,
  // since a check reads facts by key.
  const scriptText = [
    ...(manifest.hooks ?? []).map((h) => h.module),
    ...(manifest.checks ?? []).map((c) => c.script),
  ]
    .map((path) => pack.files.get(path)?.bytes.toString("utf8") ?? "")
    .join("\n");
  const doc = pack.manifest;
  (manifest.facts?.requires ?? []).forEach((key, i) => {
    if (named.has(key) || scriptText.includes(key)) return;
    report({
      rule: "fact-unused",
      severity: "error",
      file: doc.file,
      line: doc.lineOf(`/facts/requires/${i}`),
      message: `facts.requires lists ${key}, but no skill, rule, hook or check names it.`,
      fix: `Name \`${key}\` where the pack needs it, or remove it from facts.requires.`,
    });
  });
  (manifest.facts?.reads ?? []).forEach((name, i) => {
    // A dotted entry is a short key, named as itself; otherwise a long fact,
    // named as docs.<name>.
    const asNamed = name.includes(".") ? name : `docs.${name}`;
    if (named.has(asNamed) || scriptText.includes(name)) return;
    report({
      rule: "fact-unused",
      severity: "error",
      file: doc.file,
      line: doc.lineOf(`/facts/reads/${i}`),
      message: `facts.reads lists ${name}, but nothing in the pack names \`${asNamed}\`.`,
      fix: `Name \`${asNamed}\` where the pack uses it, or remove it from facts.reads.`,
    });
  });
}

/** True when a dependency list names a pack, bare or as official/<name>. */
function lists(
  dependencies: readonly string[] | undefined,
  name: string,
): boolean {
  return (dependencies ?? []).some(
    (dep) => dep === name || dep === `official/${name}`,
  );
}

function checkLinks(
  pack: LoadedPack,
  manifest: Manifest,
  path: string,
  lines: readonly TextLine[],
  neighbours: Neighbours,
  report: Report,
): void {
  const file = packFilePath(pack, path);
  const ownSkills = new Set((manifest.skills ?? []).map((skill) => skill.name));
  const ownRules = new Set(manifest.rules ?? []);
  const exists = (owner: LoadedPack, target: string): boolean =>
    owner.files.has(target) || owner.folders.has(target.replace(/\/$/, ""));

  for (const link of markdownLinks(lines)) {
    const target = link.target;
    if (
      /^[a-z][a-z0-9+.-]*:/i.test(target) ||
      target.startsWith("#") ||
      target.startsWith("//")
    )
      continue;
    const unresolved = (
      message: string,
      fix = "Fix the link target.",
    ): void => {
      report({
        rule: "link-unresolved",
        severity: "error",
        file,
        line: link.line,
        message,
        fix,
      });
    };
    let decoded: string;
    try {
      decoded = decodeURIComponent(target.replace(/[#?].*$/, ""));
    } catch {
      decoded = target;
    }
    if (decoded === "") continue;
    if (decoded.startsWith("/")) {
      unresolved(`The link ${target} is absolute; links must be relative.`);
      continue;
    }
    // A pack's folders mirror the installed layout under .agents/, so a link
    // is resolved as if the pack root were .agents/.
    const resolved = posix.normalize(posix.join(posix.dirname(path), decoded));
    const [top, second = ""] = resolved.split("/");
    if (resolved.startsWith("..") || (top !== "skills" && top !== "rules")) {
      unresolved(
        `The link ${target} points outside skills/ and rules/, so it will not resolve once installed.`,
        "Link only to skill and rule files.",
      );
      continue;
    }
    const kind = top;
    const name = kind === "rules" ? second.replace(/\.md$/, "") : second;
    const own =
      kind === "skills"
        ? ownSkills.has(name)
        : ownRules.has(`rules/${name}.md`);
    if (own) {
      if (!exists(pack, resolved))
        unresolved(
          `The link ${target} points to ${resolved}, which does not exist in this pack.`,
        );
      continue;
    }

    const owner = neighbours.owner(kind, name);
    const ownerName = (owner?.manifest.value as { name?: string } | undefined)
      ?.name;
    if (owner !== undefined && ownerName !== undefined) {
      const required = lists(manifest.requires, ownerName);
      const suggested = lists(manifest.suggests, ownerName);
      if (!required && !suggested) {
        report({
          rule: "link-not-a-dependency",
          severity: "error",
          file,
          line: link.line,
          message: `The link ${target} points into the pack ${ownerName}, which this pack neither requires nor suggests.`,
          fix: `Add "${ownerName}" to requires or suggests, or remove the link.`,
        });
        continue;
      }
      if (!exists(owner, resolved)) {
        unresolved(
          `The link ${target} points to ${resolved}, which the pack ${ownerName} does not have.`,
        );
        continue;
      }
      if (!required) {
        const sentence = sentenceAround(
          lines,
          link.line,
          link.raw,
        ).toLowerCase();
        const conditional = CONDITIONAL_WORDS.some((word) =>
          new RegExp(`\\b${word}\\b`).test(sentence),
        );
        if (!conditional) {
          report({
            rule: "link-unconditional",
            severity: "warning",
            file,
            line: link.line,
            message: `The link ${target} points into the suggested pack ${ownerName}, in a sentence that does not say "if it is installed".`,
            fix: `Make the sentence conditional, as in "If the ${name} ${kind === "skills" ? "skill" : "rule"} is installed, ...".`,
          });
        }
      }
      continue;
    }

    const dependencies = [
      ...(manifest.requires ?? []),
      ...(manifest.suggests ?? []),
    ];
    // A dependency is unseen unless the whole source is loaded and holds it.
    const unseen = dependencies.filter(
      (dep) =>
        !(
          neighbours.wholeSource &&
          neighbours.packNames.has(dep.replace(/^official\//, ""))
        ),
    );
    if (unseen.length > 0) {
      report({
        rule: "link-unchecked",
        severity: "warning",
        file,
        line: link.line,
        message: `The link ${target} points outside this pack, into ${resolved}; it may belong to ${unseen.join(", ")}, which cannot be checked from here.`,
        fix: "Validate the whole source, or check the link by hand.",
        link: { target: resolved, packs: unseen },
      });
    } else if (dependencies.length === 0) {
      report({
        rule: "link-not-a-dependency",
        severity: "error",
        file,
        line: link.line,
        message: `The link ${target} points outside this pack, and the pack requires and suggests nothing.`,
        fix: "Add the pack that holds the target to requires or suggests, or remove the link.",
      });
    } else {
      unresolved(
        `The link ${target} points to ${resolved}, which no required or suggested pack has.`,
      );
    }
  }
}
