import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { CommandIo, GlobalOptions } from "../src/cli/command.ts";
import { runPlan, type Plan } from "../src/cli/plan.ts";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

interface TestIo extends CommandIo {
  readonly printed: { out: string; err: string };
  readonly questions: string[];
}

/** A repository with one file, and an io whose answers the test gives. */
function setup(io: {
  terminal: boolean;
  env?: Record<string, string>;
  answer?: boolean;
  /** One answer per question, in order; overrides `answer`. */
  answers?: boolean[];
}): TestIo {
  const cwd = mkdtempSync(join(tmpdir(), "keelson-plan-"));
  temps.push(cwd);
  writeFileSync(join(cwd, "keep.md"), "old\n");
  const printed = { out: "", err: "" };
  const questions: string[] = [];
  const answers =
    io.answers ?? (io.answer === undefined ? [] : [io.answer, io.answer]);
  return {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    terminal: io.terminal,
    env: io.env ?? {},
    cwd,
    ask: (question) => {
      questions.push(question);
      const answer = answers.shift();
      if (answer === undefined) throw new Error("unexpected question");
      return Promise.resolve(answer);
    },
    prompt: () => Promise.reject(new Error("unexpected prompt")),
    select: () => Promise.reject(new Error("unexpected list")),
    multiselect: () => Promise.reject(new Error("unexpected list")),
    printed,
    questions,
  };
}

const plan: Plan = {
  changes: [
    { action: "create", path: "skills/new/SKILL.md", content: "# new\n" },
    { action: "change", path: "keep.md", content: "new\n" },
  ],
  notes: ["The pack example-pack is added."],
  warnings: ["The pack comes from a source that is not official."],
};

const text: GlobalOptions = { yes: false, json: false };
const yes: GlobalOptions = { yes: true, json: false };

function applied(io: TestIo): boolean {
  return readFileSync(join(io.cwd, "keep.md"), "utf8") === "new\n";
}

function untouched(io: TestIo): boolean {
  return (
    readFileSync(join(io.cwd, "keep.md"), "utf8") === "old\n" &&
    !existsSync(join(io.cwd, "skills"))
  );
}

describe("runPlan", () => {
  it("asks in an interactive run and applies the plan on yes", async (t) => {
    const io = setup({ terminal: true, answer: true });
    const result = await runPlan(plan, text, io);
    assert.deepEqual(result, { outcome: "applied", exitCode: 0 });
    assert.equal(io.questions.length, 1);
    assert.ok(applied(io));
    t.assert.snapshot(io.printed);
  });

  it("changes nothing when the answer is no", async (t) => {
    const io = setup({ terminal: true, answer: false });
    const result = await runPlan(plan, text, io);
    assert.equal(result.outcome, "declined");
    assert.notEqual(result.exitCode, 0);
    assert.ok(untouched(io));
    t.assert.snapshot(io.printed);
  });

  it("applies without asking with --yes, also without a terminal", async () => {
    const io = setup({ terminal: false });
    const result = await runPlan(plan, yes, io);
    assert.deepEqual(result, { outcome: "applied", exitCode: 0 });
    assert.deepEqual(io.questions, []);
    assert.ok(applied(io));
  });

  it("shows the plan and changes nothing without a terminal and without --yes", async (t) => {
    const io = setup({ terminal: false });
    const result = await runPlan(plan, text, io);
    assert.equal(result.outcome, "needs-yes");
    assert.notEqual(result.exitCode, 0);
    assert.deepEqual(io.questions, []);
    assert.ok(untouched(io));
    assert.match(io.printed.out, /skills\/new\/SKILL\.md/);
    assert.match(io.printed.err, /--yes/);
    t.assert.snapshot(io.printed);
  });

  it("treats CI like no terminal", async () => {
    const io = setup({ terminal: true, env: { CI: "1" } });
    const result = await runPlan(plan, text, io);
    assert.equal(result.outcome, "needs-yes");
    assert.deepEqual(io.questions, []);
    assert.ok(untouched(io));
  });

  it("asks nothing and exits 0 when the plan changes no file", async () => {
    const io = setup({ terminal: false });
    const result = await runPlan(
      { changes: [], notes: [], warnings: [] },
      text,
      io,
    );
    assert.deepEqual(result, { outcome: "unchanged", exitCode: 0 });
    assert.deepEqual(io.questions, []);
  });

  it("prints the plan and its outcome as one JSON document with --json", async () => {
    const io = setup({ terminal: false });
    await runPlan(plan, { yes: false, json: true }, io);
    assert.deepEqual(JSON.parse(io.printed.out), {
      outcome: "needs-yes",
      changes: [
        { action: "create", path: "skills/new/SKILL.md" },
        { action: "change", path: "keep.md" },
      ],
      notes: plan.notes,
      warnings: plan.warnings,
    });
  });

  it("keeps stdout for data when an interactive --json run asks", async () => {
    const io = setup({ terminal: true, answer: true });
    await runPlan(plan, { yes: false, json: true }, io);
    assert.equal(
      (JSON.parse(io.printed.out) as { outcome: string }).outcome,
      "applied",
    );
    assert.match(io.printed.err, /skills\/new\/SKILL\.md/);
  });
});

describe("runPlan with questions", () => {
  const asking: Plan = {
    ...plan,
    questions: [
      {
        about: "the hooks of dev/example-pack, which run on their own",
        items: ["hook warn-on-edit"],
        question: "Install the hooks of dev/example-pack?",
      },
      {
        about: "the scripts of dev/example-pack",
        items: ["skills/new/run.py  12 bytes  python"],
        question: "Give consent to the scripts of dev/example-pack?",
      },
    ],
  };

  it("asks each question in order, then the plan, and applies on yes", async (t) => {
    const io = setup({ terminal: true, answers: [true, true, true] });
    const result = await runPlan(asking, text, io);
    assert.deepEqual(result, { outcome: "applied", exitCode: 0 });
    assert.deepEqual(io.questions, [
      "Install the hooks of dev/example-pack?",
      "Give consent to the scripts of dev/example-pack?",
      "Apply this plan?",
    ]);
    assert.ok(applied(io));
    t.assert.snapshot(io.printed);
  });

  it("stops at the first no and changes nothing", async () => {
    const io = setup({ terminal: true, answers: [true, false] });
    const result = await runPlan(asking, text, io);
    assert.deepEqual(result, { outcome: "declined", exitCode: 1 });
    assert.equal(io.questions.length, 2);
    assert.ok(untouched(io));
  });

  for (const [label, io, globals] of [
    ["with --yes", { terminal: true }, yes],
    ["without a terminal", { terminal: false }, text],
    ["in CI", { terminal: true, env: { CI: "" } }, text],
  ] as const) {
    it(`asks nothing, says what is missing and changes nothing ${label}`, async (t) => {
      const testIo = setup(io);
      const result = await runPlan(asking, globals, testIo);
      assert.deepEqual(result, { outcome: "needs-consent", exitCode: 1 });
      assert.deepEqual(testIo.questions, []);
      assert.ok(untouched(testIo));
      t.assert.snapshot(testIo.printed);
    });
  }

  it("reports the questions with --json", async () => {
    const io = setup({ terminal: false });
    await runPlan(asking, { yes: true, json: true }, io);
    const data = JSON.parse(io.printed.out) as {
      outcome: string;
      questions: string[];
    };
    assert.equal(data.outcome, "needs-consent");
    assert.deepEqual(data.questions, [
      "the hooks of dev/example-pack, which run on their own",
      "the scripts of dev/example-pack",
    ]);
  });
});
