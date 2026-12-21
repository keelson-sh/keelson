// The done criteria of roadmap stage 8, "Kickoff" (docs/roadmap.md):
//
//   A maintainer's own run passes. The shop website is built. The watched
//   kickoff passes.
//
// Shown here as far as a test can show it, with the official catalog
// served from its fixture copy (test/fixtures/catalog, byte copies of the
// released catalog): for each verified agent (ADR 0064), `init` in a new,
// empty folder installs the core bundle, kickoff and grilling with it;
// the kickoff skill and its phase files land in a skills folder that
// agent reads, with kickoff marked manual for it; the line that says how
// to start kickoff names the agent; and keelson's verify and the runner's
// pass on the result.
//
// Only the real runs show the rest: that an agent runs the kickoff
// interview from these files, that the shop website is built through it,
// and that a non-technical person confirms their project brief.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { parse } from "yaml";
import agentTable from "../src/formats/agent-table.json" with { type: "json" };
import { LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  fixtureRepository,
  servedEnv,
  type SourceRepository,
} from "./git-helpers.ts";
import {
  filesIn,
  root,
  run,
  spawnRunner,
  tempDir,
  text,
} from "./repo-helpers.ts";

const OFFICIAL = "https://github.com/keelson-sh/keelson-catalog";
const CATALOG = join(root, "test/fixtures/catalog");
const KICKOFF_SKILL = join(CATALOG, "packs/kickoff/skills/kickoff");

/** The verified agents (ADR 0064). */
const VERIFIED = ["claude-code", "codex", "kimi-code"] as const;

interface SkillsRow {
  readonly id: string;
  readonly skills: {
    readonly reads: readonly string[];
    readonly manualMarker: {
      readonly file: string;
      readonly key: readonly string[];
      readonly value: unknown;
    };
  };
}

const rows = (agentTable as { agents: readonly SkillsRow[] }).agents;

/** The value at `key` in the frontmatter of a SKILL.md, or in a YAML file. */
function markerValue(
  file: string,
  content: string,
  key: readonly string[],
): unknown {
  const yaml = file.endsWith("SKILL.md")
    ? (/^---\n([\s\S]*?)\n---\n/.exec(content)?.[1] ?? "")
    : content;
  let value: unknown = parse(yaml);
  for (const part of key)
    value = (value as Record<string, unknown> | undefined)?.[part];
  return value;
}

let official: SourceRepository;
before(() => {
  official = fixtureRepository(CATALOG);
});

describe("stage 8 done criteria: init sets up kickoff in an empty folder", () => {
  for (const agent of VERIFIED) {
    it(`for ${agent}: core installs kickoff and grilling, the agent finds the kickoff skill, verify passes`, async () => {
      const dir = join(tempDir("keelson-stage-8-"), "corner-shop");
      mkdirSync(dir);
      const env = servedEnv({ [OFFICIAL]: official });
      // Which agents: this one; which set: the recommended one;
      // create a git repository? yes; apply? yes.
      const result = await run(dir, ["init"], {
        picked: [[agent], "recommended"],
        answers: [true, true],
        io: { env },
      });
      assert.equal(result.code, 0, result.err);

      const packs = (
        JSON.parse(text(dir, LOCKFILE_PATH)) as {
          packs: Record<string, { via?: string }>;
        }
      ).packs;
      for (const name of ["official/kickoff", "official/grilling"])
        assert.equal(packs[name]?.via, "official/core", name);

      const row = rows.find((candidate) => candidate.id === agent);
      assert.ok(row !== undefined);
      // The first of the folders the agent reads that holds the skill.
      const folder = row.skills.reads.find(
        (candidate) => filesIn(dir, `${candidate}/kickoff`).size > 0,
      );
      assert.ok(folder !== undefined, `no skills folder of ${agent}`);
      const installed = filesIn(dir, `${folder}/kickoff`);
      const shipped = filesIn(KICKOFF_SKILL, ".");
      assert.deepEqual(
        [...installed.keys()].sort(),
        [...shipped.keys()].sort(),
      );
      for (const [path, bytes] of shipped)
        if (/^phase-\d/.test(path)) assert.equal(installed.get(path), bytes);
      const marker = row.skills.manualMarker;
      assert.deepEqual(
        markerValue(
          marker.file,
          text(dir, `${folder}/kickoff/${marker.file}`),
          marker.key,
        ),
        marker.value,
      );
      assert.ok(
        readFileSync(join(dir, folder, "grilling/SKILL.md")).length > 0,
      );

      const lines = result.out.trimEnd().split("\n");
      const hint = lines.find((line) => line.startsWith("To start kickoff"));
      assert.ok(hint?.includes(agent) && hint.includes("kickoff skill"));

      const verify = await run(dir, ["verify", "--json"], { io: { env } });
      assert.deepEqual((JSON.parse(verify.out) as VerifyReport).findings, []);
      const runner = spawnRunner(dir, ["verify"]);
      assert.equal(runner.status, 0, runner.stdout + runner.stderr);
    });
  }
});
