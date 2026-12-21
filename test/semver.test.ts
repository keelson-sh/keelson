import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareVersions,
  isLineRaised,
  lineOf,
} from "../src/formats/semver.ts";

describe("compareVersions", () => {
  it("orders versions by Semantic Versioning 2.0.0 precedence", () => {
    // The precedence examples of semver.org, section 11, in ascending order.
    const ascending = [
      "1.0.0-alpha",
      "1.0.0-alpha.1",
      "1.0.0-alpha.beta",
      "1.0.0-beta",
      "1.0.0-beta.2",
      "1.0.0-beta.11",
      "1.0.0-rc.1",
      "1.0.0",
      "2.0.0",
      "2.1.0",
      "2.1.1",
      "10.0.0",
    ];
    for (let i = 0; i < ascending.length; i++) {
      for (let j = 0; j < ascending.length; j++) {
        const a = ascending[i] as string;
        const b = ascending[j] as string;
        assert.equal(
          Math.sign(compareVersions(a, b)),
          Math.sign(i - j),
          `${a} vs ${b}`,
        );
      }
    }
  });

  it("ignores build metadata", () => {
    assert.equal(compareVersions("1.0.0+build.1", "1.0.0+build.2"), 0);
  });

  it("throws on a value that is not a semantic version", () => {
    assert.throws(() => compareVersions("1.0", "1.0.0"), /not a semantic/);
  });
});

describe("release lines (ADR 0097)", () => {
  it("is the major number from 1.0.0, and the major and minor below it", () => {
    assert.equal(lineOf("2.1.0-rc.1"), "2");
    assert.equal(lineOf("0.3.1"), "0.3");
  });

  it("is raised by a higher major, and below 1.0.0 by a higher minor", () => {
    assert.equal(isLineRaised("1.4.0", "2.0.0"), true);
    assert.equal(isLineRaised("1.4.0", "1.5.0"), false);
    assert.equal(isLineRaised("0.1.0", "0.2.0"), true);
    assert.equal(isLineRaised("0.1.0", "0.1.1"), false);
    assert.equal(isLineRaised("0.9.0", "1.0.0"), true);
    assert.equal(isLineRaised("2.0.0", "1.9.0"), false);
  });
});
