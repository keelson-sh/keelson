import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandIo } from "../src/cli/command.ts";
import { pickBundles, type CatalogBundle } from "../src/cli/init-bundles.ts";

const bundles: CatalogBundle[] = [
  { name: "core", description: "Every repository.", packs: ["kickoff"] },
  {
    name: "python-django",
    description: "Python and Django.",
    packs: ["python-django"],
    stack: ["python", "django"],
  },
  { name: "software-engineering", description: "Any stack.", packs: ["tdd"] },
];

/** An io whose list question records the values offered and ticks none. */
function listing(offered: string[][]): CommandIo {
  return {
    multiselect: (_question: string, choices: readonly { value: string }[]) => {
      offered.push(choices.map((choice) => choice.value));
      return Promise.resolve([]);
    },
  } as unknown as CommandIo;
}

describe("init's bundles and stack bundles (ADR 0098)", () => {
  it("does not offer a bundle with a stack in the list", async () => {
    const offered: string[][] = [];
    const picked = await pickBundles(
      { coreOnly: false, named: undefined, interactive: true },
      bundles,
      listing(offered),
    );
    assert.deepEqual(offered, [["software-engineering"]]);
    assert.deepEqual(picked, ["official/core"]);
  });

  it("installs a stack bundle --bundles names", async () => {
    const picked = await pickBundles(
      { coreOnly: false, named: "python-django", interactive: false },
      bundles,
      listing([]),
    );
    assert.deepEqual(picked, ["official/core", "official/python-django"]);
  });
});
