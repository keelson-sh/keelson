import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  bareName,
  installedCheckScript,
  installedHookModule,
  installedPath,
  packPath,
} from "../src/formats/install-paths.ts";
import { resolveLocal } from "../src/cli/local-source.ts";
import type { ResolvedPack } from "../src/cli/resolver.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The fixture pack `name`, read from the fixture source. */
function resolveFixture(name: string): Promise<ResolvedPack> {
  const resolution = resolveLocal(
    join(root, "test/fixtures/source"),
    "test/fixtures/source",
    name,
  );
  assert.ok(resolution.kind === "pack");
  return Promise.resolve(resolution.pack);
}

/** Path inside the pack to installed path, for every file of the fixture pack. */
async function paths(name: string): Promise<Record<string, string>> {
  const pack = await resolveFixture(name);
  return Object.fromEntries(
    [...pack.files.keys()]
      .sort()
      .map((path) => [path, installedPath(name, pack.manifest, path)]),
  );
}

describe("install paths", () => {
  it("puts skills and rules in the flat folders agents read", async () => {
    assert.deepEqual(await paths("example-pack"), {
      "rules/example-rule.md": ".agents/rules/example-rule.md",
      "skills/example-skill/reference.md":
        ".agents/skills/example-skill/reference.md",
      "skills/example-skill/SKILL.md": ".agents/skills/example-skill/SKILL.md",
    });
  });

  it("puts hooks and checks under the pack's name, and keeps every file of a skill folder", async () => {
    assert.deepEqual(await paths("helper-pack"), {
      "checks/has-readme.mjs":
        ".agents/keelson/checks/helper-pack/has-readme.mjs",
      "hooks/warn-on-edit.mjs":
        ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs",
      "rules/helper-always.md": ".agents/rules/helper-always.md",
      "skills/helper-skill/agents/openai.yaml":
        ".agents/skills/helper-skill/agents/openai.yaml",
      "skills/helper-skill/SKILL.md": ".agents/skills/helper-skill/SKILL.md",
    });
  });

  it("puts the upstream license and NOTICE files under licenses/<pack>/", async () => {
    assert.deepEqual(await paths("adapted-pack"), {
      "skills/review-code/scripts/count.py":
        ".agents/skills/review-code/scripts/count.py",
      "skills/review-code/SKILL.md": ".agents/skills/review-code/SKILL.md",
      "skills/review-diff/SKILL.md": ".agents/skills/review-diff/SKILL.md",
      "UPSTREAM-LICENSE":
        ".agents/keelson/licenses/adapted-pack/UPSTREAM-LICENSE",
      "UPSTREAM-NOTICE":
        ".agents/keelson/licenses/adapted-pack/UPSTREAM-NOTICE",
    });
  });

  it("keeps an origin file's path inside the pack, wherever it sits", async () => {
    const pack = await resolveFixture("adapted-pack");
    const manifest = {
      ...pack.manifest,
      origin: {
        ...(pack.manifest.origin ?? assert.fail("adapted-pack has an origin")),
        licenseFile: "skills/review-code/LICENSE",
      },
    };
    assert.equal(
      installedPath("adapted-pack", manifest, "skills/review-code/LICENSE"),
      ".agents/keelson/licenses/adapted-pack/skills/review-code/LICENSE",
    );
  });

  it("maps a lockfile's hook modules and check scripts to where install puts them", async () => {
    const pack = await resolveFixture("helper-pack");
    const { hooks = [], checks = [] } = pack.manifest;
    assert.ok(hooks.length > 0 && checks.length > 0);
    for (const hook of hooks) {
      assert.equal(
        installedHookModule("official/helper-pack", hook.module),
        installedPath("helper-pack", pack.manifest, hook.module),
      );
    }
    for (const check of checks) {
      assert.equal(
        installedCheckScript("official/helper-pack", check.script),
        installedPath("helper-pack", pack.manifest, check.script),
      );
    }
  });

  it("refuses a hook module or check script outside its folder", () => {
    assert.throws(() => installedHookModule("acme/x", "checks/a.mjs"), Error);
    assert.throws(() => installedCheckScript("acme/x", "hooks/a.mjs"), Error);
  });

  it("leaves the namespace out of every path", () => {
    assert.equal(bareName("dev/helper-pack"), "helper-pack");
  });

  it("refuses a path no pack installs", async () => {
    const pack = await resolveFixture("example-pack");
    for (const path of ["pack.json", "docs/notes.md"]) {
      assert.throws(
        () => installedPath("example-pack", pack.manifest, path),
        Error,
      );
    }
  });

  it("maps every installed path back to its path inside the pack, for a fork (ADR 0071)", async () => {
    for (const name of ["example-pack", "helper-pack", "adapted-pack"]) {
      for (const [inPack, installed] of Object.entries(await paths(name)))
        assert.equal(packPath(name, installed), inPack);
    }
    assert.equal(packPath("helper-pack", "src/a.ts"), undefined);
    assert.equal(
      packPath("helper-pack", ".agents/keelson/hooks/other/a.mjs"),
      undefined,
    );
  });
});
