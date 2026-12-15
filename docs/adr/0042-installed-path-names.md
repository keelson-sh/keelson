# ADR 0042: Installed path names

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson writes one `.gitattributes` line per pack-owned file,
`<path> text eol=lf` or `<path> -text`
([ADR 0041](0041-keelsons-generated-files.md)). Git reads the first word of a
line as a pattern: a space ends it, and `*`, `?`, `[` and `\` are glob
characters. A file whose path holds a space or a glob character would get a line
that matches another file, or none. A C-style quoted pattern can hold such a
name, but whether git reads it depends on the git version that reads
`.gitattributes`. The spec said nothing about which file names a pack may use.
Other agents' config files, written in later stages, meet the same question for
the paths they name.

## Decision

- **A new validator error, `file-path-invalid`:** every file a pack installs, as
  the manifest lists it (origin files included), has a path of ASCII letters,
  digits, `.`, `_`, `-` and `/` only. The fix is to rename the file or folder.
  Adapted third-party skills with other names are renamed when they are adapted.
- **Install refuses such a file from any source.** For a non-official source the
  validator error already stops the install. Findings on an official pack are
  report-only, so the install planner checks every installed path with the same
  pattern and refuses the pack when one is not plain. The `.gitattributes` line
  is therefore always exact.
- **The rule is an error from the start.** A new rule is normally a warning for
  one CLI release first
  ([Validator](../spec/validator.md#rolling-out-new-rules)), but no keelson
  release exists yet, so there is no release for the warning to apply to.

## Consequences

- Every line of the keelson block in `.gitattributes` is exact on every git
  version, and every reader of the block can take a path as written.
- The same limit protects pack paths that later stages write into other agents'
  config.
- A pack author cannot use spaces, non-ASCII letters or glob characters in file
  names. Third-party content is renamed when it is adapted.

## Alternatives considered

- **Escape in the line:** a backslash before glob characters, and the C-style
  quoted form for spaces. Allows any name, but the quoted form depends on the
  git version reading `.gitattributes`, and every reader of the block must
  unescape.
- **Skip such files:** no `.gitattributes` line for a path that cannot be
  written plainly. Its hash still normalises CRLF, so verify still passes.
  Simple, but those files are not kept with LF endings.

## Related

- [ADR 0027](0027-adapt-third-party-skills.md),
  [ADR 0034](0034-validator-rules.md),
  [ADR 0041](0041-keelsons-generated-files.md)
- [Validator](../spec/validator.md#structure),
  [Pack format](../spec/pack-format.md#names-and-fields),
  [Lockfile and updates](../spec/lockfile-and-updates.md#content-hash)
