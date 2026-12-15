# ADR 0017: Hooks, MCP config and checks only from the official catalog in v1

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Hooks fire on agent events and MCP servers start with each session, on every
teammate's machine after a pull. The one person who consented at install time
is not everyone the code runs for. Some multi-agent tools refuse to install
MCP servers, hooks and permissions from a remote source at all, for this
reason. No team currently uses a non-official source, so restricting it costs
nothing today. Because the catalog is an ordinary git source
([ADR 0015](0015-separate-cli-and-catalog-repos.md)), "official" has to be an
identity the CLI can check.

## Decision

- In v1, hooks, MCP config and checks come only from the official catalog, or
  are project-owned. Other sources are limited to skills and rules.

  | Source               | Skills and rules      | Hooks, MCP config, checks                           |
  | -------------------- | --------------------- | --------------------------------------------------- |
  | Official catalog     | yes                   | yes                                                 |
  | Any other git source | yes, after validation | no, in v1                                           |
  | A local folder       | yes                   | yes, with a prompt; never passes `verify` elsewhere |
  | The project itself   | yes                   | yes                                                 |

- **Official is a URL.** A source is official when its normalised URL (HTTPS or
  SSH form, with or without `.git`) equals
  `github.com/keelson-sh/keelson-catalog`. A fork or mirror is not official.
- **Script consent.** A script inside a skill folder from a non-official source
  needs consent. At install keelson lists every script with path, size and
  language and asks for a yes for the pack as a whole; without it the pack is
  not installed. The lockfile records the date and the hash of each script
  agreed to. A new or changed script needs a new yes at update. At run time,
  the entry file's keelson block names the unverified packs and tells the agent
  to ask before running a script from one. keelson cannot stop an agent from
  running a file; each person's real control is their agent's permission
  prompt.
- **Integrity** rests on the commit and content hashes pinned in the lockfile, a
  moved tag being an error, and review of update diffs, which name every
  executable change. Signed tags are not required in v1.
- The formats leave room to lift the limit: the lockfile can hold a consent
  entry per executable part, and a verification result for signatures.

## Consequences

- The limit is a postponement, not a principle. Lifting it later needs no
  format change.
- Whoever controls the catalog repository controls what `official` means. The
  catalog repository mitigates this with two-factor authentication on
  maintainer accounts, branch protection on the main branch, and a tag ruleset
  so that only release CI can create or move `keelson/*` tags. These are
  catalog settings, not CLI features. See [Risks](../risks.md).
- Signature verification would need key setup on every machine that updates,
  which works against the no-setup goal; it is deferred.

## Alternatives considered

- **Any source may carry everything, behind consent prompts.** The largest
  piece of security design in v1, for a path nobody uses yet.
- **Restricting other sources permanently.** Unnecessary; the formats allow the
  limit to be lifted once consent is designed.

## Related

- [ADR 0016](0016-curated-catalog-plus-git-sources.md),
  [ADR 0019](0019-fork-makes-a-pack-project-owned.md),
  [ADR 0023](0023-checks-are-node-scripts.md)
- [Sources and trust](../spec/sources-and-trust.md), [Risks](../risks.md)
