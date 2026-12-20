# ADR 0086: Product names in their own casing

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The `product-name` rule matched its list of company and product names as whole
words, ignoring case ([ADR 0034](0034-validator-rules.md)). Two kinds of text
were flagged that do not name a product:

- An everyday word that is also a product's name, written in lowercase, such as
  "contentful", "slack" or "notion".
- A fixed phrase that holds a product's name in the same casing. The web metric
  "Largest Contentful Paint" spells "Contentful" as the company does, so the
  catalog's `seo-audit` pack carries a `keelson-ignore product-name` exemption
  on the line that names it.

Matching only the product's own casing ends the first kind but not the second:
the metric's "Contentful" has the company's casing.

## Decision

- **Own casing.** Each entry in the product list is written in the product's own
  casing, such as `Contentful`, `HubSpot`, `PayPal` and `NVIDIA`, and is matched
  only in that casing, still as a whole word. "Contentful" is a hit;
  "contentful" is not. Stack and tool names and commands are still matched
  ignoring case.
- **Phrases.** A second short list beside the product names, in
  `src/validator/heuristics.ts`, holds phrases that contain a product's name
  without naming the product. The check skips them, ignoring case. It starts
  with "Largest Contentful Paint". A line that has such a phrase and names the
  product elsewhere is still flagged.
- **A pack's stack.** A product name that the pack's `stack` field lists is
  still not flagged; the comparison with `stack` ignores case, as before.

## Consequences

- The `seo-audit` exemption exempts nothing. Until the catalog removes it,
  `keelson validate` reports it as `exemption-unused`, a warning; with
  `--strict` the run still passes.
- A product name in another casing, such as "Nvidia" or "Hubspot", is no longer
  flagged.
- The joined spelling `HuggingFace` keeps its own entry beside `Hugging Face`,
  in the casing the product uses when the words are joined.
- A new false hit of the second kind is fixed by adding its phrase to the list,
  not by an exemption in each pack.

## Alternatives considered

- **Own casing only, keeping the exemption.** Rejected: the metric would still
  be flagged, and every pack that names it would need an exemption.
- **Removing "Contentful" from the list.** Rejected: the company's name would no
  longer be flagged.
- **Several casings per product.** Rejected for now: it doubles the list for
  spellings no pack has used. A casing that turns up can be added as its own
  entry.

## Related

- [ADR 0034](0034-validator-rules.md)
- [Validator](../spec/validator.md#generic-content)
