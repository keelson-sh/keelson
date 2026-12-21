// Text keelson did not write, such as a catalog index's or a manifest's
// descriptions, cleaned before it is printed or put in a JSON document
// (ADR 0101, "Untrusted text"). A terminal must not act on it, and a reader
// must see the characters as they are ordered.

/** The longest description shown, in characters. */
export const DESCRIPTION_LIMIT = 300;

/** The longest name or other short field shown, in characters. */
export const NAME_LIMIT = 100;

// ESC followed by a control sequence (CSI), an operating system command or
// another string command (OSC, DCS, SOS, PM, APC, ended by BEL or ST), or a
// single character; and the one-byte C1 forms of CSI and of the string
// commands.
const ESCAPE_SEQUENCE = new RegExp(
  [
    "\\u001b\\[[0-?]*[ -/]*[@-~]",
    "\\u001b[\\]PX^_][^\\u0007\\u001b\\u009c]*(?:\\u0007|\\u001b\\\\|\\u009c)?",
    "\\u001b[ -/]*[0-~]",
    "\\u009b[0-?]*[ -/]*[@-~]",
    "[\\u0090\\u0098\\u009d\\u009e\\u009f][^\\u0007\\u001b\\u009c]*(?:\\u0007|\\u001b\\\\|\\u009c)?",
  ].join("|"),
  "g",
);

/** Tabs and line breaks, which become one space. */
const BREAKS = /[\t\n\v\f\r\u0085\u2028\u2029]+/g;

/**
 * True for a C0 or C1 control character, DEL, or a bidirectional mark,
 * embedding, override or isolate (U+061C, U+200E, U+200F, U+202A to
 * U+202E, U+2066 to U+2069).
 */
function isUnsafe(code: number): boolean {
  return (
    code <= 0x1f ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x61c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

/**
 * `text` made safe to print: terminal escape sequences removed whole, line
 * breaks and tabs turned into one space, every other control character
 * and every bidirectional control removed, spaces at either end trimmed,
 * and the result cut to `limit` characters (code points), ending in `…`
 * when cut.
 */
export function cleanText(text: string, limit: number): string {
  const cleaned = Array.from(
    text.replace(ESCAPE_SEQUENCE, "").replace(BREAKS, " "),
  )
    .filter((char) => !isUnsafe(char.codePointAt(0) ?? 0))
    .join("")
    .trim();
  const chars = Array.from(cleaned);
  if (chars.length <= limit) return cleaned;
  return `${chars
    .slice(0, Math.max(0, limit - 1))
    .join("")
    .trimEnd()}…`;
}

/**
 * True when `value` is a string that matches `pattern`, is at most `limit`
 * characters and needs no cleaning: an identifier, URL, commit or licence
 * that can be shown as it is. An entry with a field that fails is left
 * out, not cleaned, since a changed identifier would name something else.
 */
export function isSafeIdentifier(
  value: unknown,
  pattern: RegExp,
  limit: number = NAME_LIMIT,
): value is string {
  return (
    typeof value === "string" &&
    pattern.test(value) &&
    Array.from(value).length <= limit &&
    cleanText(value, limit) === value
  );
}
