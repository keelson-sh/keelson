// What keelson says about an agent id its agent table does not have
// (docs/spec/cli.md#agents; ADR 0083): the closest known ids, if any, and
// the command that lists them all, in place of every id in the table.
//
// Bundled into the runner, so only plain JavaScript that runs on the
// runner's Node floor is used (ADR 0031).

/** The command that lists every id in the agent table. */
export const KNOWN_AGENTS_COMMAND = "keelson agents known";

/** The most close ids named for one unknown id. */
const MOST_CLOSE = 3;

/** The number of single-character edits that turn `a` into `b`. */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const replace =
        (previous[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(
        Math.min(
          replace,
          (previous[j] as number) + 1,
          (current[j - 1] as number) + 1,
        ),
      );
    }
    previous = current;
  }
  return previous[b.length] as number;
}

/**
 * The known ids of `ids` closest to `given`, at most three, closest first
 * and in `ids` order on a tie. An id is close when, ignoring case, it is at
 * most one edit from `given` (two when `given` has more than four
 * characters), when it begins with `given` of three or more characters, or
 * when `given` is the id followed by `-` and more.
 */
export function closestIds(given: string, ids: readonly string[]): string[] {
  const wanted = given.toLowerCase();
  const most = wanted.length > 4 ? 2 : 1;
  return ids
    .map((id, index) => ({ id, index, distance: editDistance(wanted, id) }))
    .filter(
      ({ id, distance }) =>
        distance <= most ||
        (wanted.length >= 3 && id.startsWith(wanted)) ||
        wanted.startsWith(`${id}-`),
    )
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .slice(0, MOST_CLOSE)
    .map(({ id }) => id);
}

/**
 * One sentence saying that the agent table has no agent `given`, and
 * naming the closest known ids of `ids` or saying that none is close.
 */
export function unknownAgent(given: string, ids: readonly string[]): string {
  const close = closestIds(given, ids);
  const missing = `keelson's agent table has no agent "${given}"`;
  if (close.length === 0) return `${missing}, and no known id is close to it.`;
  if (close.length === 1)
    return `${missing}; the closest known id is ${close[0] as string}.`;
  const last = close.pop() as string;
  return `${missing}; the closest known ids are ${close.join(", ")} and ${last}.`;
}
