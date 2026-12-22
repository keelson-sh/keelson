// git-guard: blocks git commands that throw away work that cannot be
// recovered, rewrite shared history, or push to the default branch, before
// an agent runs them.
//
// keelson's runner calls this module on `before-shell-command` with
// `{ event, command, cwd }`. It reads the command as a shell would split
// it: commands joined by `&&`, `||`, `;`, `|`, `&` or a new line, inside
// `( )`, `$( )` and backticks, and inside `sh -c`, `bash -c` and `eval`;
// with quotes, escapes, comments, redirections and here-documents; after
// variable assignments and the prefixes `sudo`, `env`, `command`, `exec`,
// `nohup` and `time`; and with git's own options before the subcommand,
// such as `-C <dir>` and `-c <key>=<value>`.
//
// Blocked:
//   push --force, -f, --force-with-lease, or a `+` refspec
//   push --delete, -d, or a `:branch` refspec
//   push to the default branch: `main`, `master`, or the branch the
//     remote's HEAD names; by a refspec, or with no refspec while that
//     branch is checked out; and push --all, --branches or --mirror
//   reset --hard
//   clean -f (not with -n or --dry-run)
//   checkout -- <path>, checkout .
//   restore, unless with --staged and without --worktree
//   branch -D, or --delete with --force
//   stash drop, stash clear
//   filter-branch
//   reflog expire
//   gc --prune=now
//
// A push of any other branch is allowed, so an agent can push its branch
// and open a pull request. To tell which branch a push without a refspec
// sends, and what the remote's default branch is, the module asks git in
// the folder the command runs in: the hook's `cwd`, a `cd <dir>` earlier
// in the command, and git's `-C <dir>`. When git cannot say, the push is
// allowed: the guard never blocks on its own failure.
//
// The person can still run any of these themselves; the reason says so.

import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { resolve } from "node:path";

/** Words that start a command without being the command. */
const KEYWORDS = new Set([
  "!",
  "{",
  "}",
  "if",
  "then",
  "else",
  "elif",
  "while",
  "until",
  "do",
  "exec",
  "nohup",
]);

/** Shells whose `-c` argument is a script to read. */
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);

/** git's options before the subcommand that take the next word as value. */
const GIT_VALUE_OPTIONS = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--config-env",
]);

/** The options of a push that take the next word as value. */
const PUSH_VALUE_OPTIONS = new Set([
  "-o",
  "--push-option",
  "--repo",
  "--receive-pack",
  "--exec",
]);

/** The branch names that are a default branch whatever the remote says. */
const DEFAULT_BRANCHES = ["main", "master"];

/** Redirection operators, longest first. */
const OPERATORS = [
  "&>>",
  "<<<",
  "<<-",
  "&>",
  ">>",
  ">&",
  ">|",
  "<<",
  "<&",
  "<>",
  ">",
  "<",
];

/**
 * Reads `source` as a shell script and returns its simple commands, each
 * as its words (quotes removed) and its text as written. Reading starts
 * at `start`; with `nested`, it stops after the `)` that closes a
 * `$(` or `(` opened before `start`, and returns where it stopped.
 */
function readScript(source, start = 0, nested = false) {
  const commands = [];
  let words = [];
  let word = null;
  let commandStart = -1;
  let commandEnd = -1;
  let redirect = null;
  const heredocs = [];
  let i = start;

  const begin = (at) => {
    if (word === null) {
      word = "";
      if (commandStart < 0) commandStart = at;
    }
  };
  const endWord = () => {
    if (word === null) return;
    if (redirect !== null) {
      if (redirect.heredoc) heredocs.push({ end: word, tabs: redirect.tabs });
      redirect = null;
    } else {
      words.push(word);
    }
    commandEnd = i;
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) {
      commands.push({ words, text: source.slice(commandStart, commandEnd) });
    }
    words = [];
    commandStart = -1;
    commandEnd = -1;
  };
  const skipHeredocs = () => {
    while (heredocs.length > 0) {
      const { end, tabs } = heredocs.shift();
      while (i < source.length) {
        let lineEnd = source.indexOf("\n", i);
        if (lineEnd < 0) lineEnd = source.length;
        let line = source.slice(i, lineEnd);
        if (tabs) line = line.replace(/^\t+/, "");
        i = lineEnd + 1;
        if (line === end) break;
      }
    }
  };
  const nestedRead = (from) => {
    const inner = readScript(source, from, true);
    commands.push(...inner.commands);
    return inner.end;
  };

  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === ")" && nested) {
      endCommand();
      return { commands, end: i + 1 };
    }
    if (c === " " || c === "\t" || c === "\r") {
      endWord();
      i += 1;
    } else if (c === "\n") {
      endCommand();
      i += 1;
      skipHeredocs();
    } else if (c === "#" && word === null) {
      while (i < source.length && source[i] !== "\n") i += 1;
    } else if (c === "'") {
      begin(i);
      const close = source.indexOf("'", i + 1);
      const stop = close < 0 ? source.length : close;
      word += source.slice(i + 1, stop);
      i = stop + 1;
    } else if (c === '"') {
      begin(i);
      i += 1;
      while (i < source.length && source[i] !== '"') {
        const d = source[i];
        if (d === "\\" && i + 1 < source.length) {
          const e = source[i + 1];
          if (e !== "\n") word += '$`"\\'.includes(e) ? e : `\\${e}`;
          i += 2;
        } else if (d === "$" && source[i + 1] === "(") {
          const end = nestedRead(i + 2);
          word += source.slice(i, end);
          i = end;
        } else if (d === "`") {
          const end = backticks(i);
          word += source.slice(i, end);
          i = end;
        } else {
          word += d;
          i += 1;
        }
      }
      i += 1;
    } else if (c === "`") {
      begin(i);
      const end = backticks(i);
      word += source.slice(i, end);
      i = end;
    } else if (c === "$" && next === "(") {
      begin(i);
      const end = nestedRead(i + 2);
      word += source.slice(i, end);
      i = end;
    } else if (c === "$" && next === "'") {
      begin(i);
      i += 2;
      while (i < source.length && source[i] !== "'") {
        if (source[i] === "\\" && i + 1 < source.length) {
          word += source[i + 1];
          i += 2;
        } else {
          word += source[i];
          i += 1;
        }
      }
      i += 1;
    } else if (c === "\\") {
      if (next === "\n") {
        i += 2;
      } else {
        begin(i);
        if (next !== undefined) word += next;
        i += 2;
      }
    } else if ((c === "<" || c === ">") && next === "(") {
      endWord();
      i = nestedRead(i + 2);
    } else if (c === "<" || c === ">" || (c === "&" && next === ">")) {
      if (word !== null && /^\d+$/.test(word) && redirect === null) {
        word = null;
      } else {
        endWord();
      }
      const operator = readOperator();
      if (operator === "<<" || operator === "<<-") {
        redirect = { heredoc: true, tabs: operator === "<<-" };
      } else if (/[<>]&$/.test(operator) && source[i] === "-") {
        // `>&-` closes a descriptor and names no file.
        i += 1;
      } else {
        // A file, a descriptor such as the `1` of `2>&1`, or a here-string.
        redirect = { heredoc: false };
      }
    } else if (c === ";" || c === "&" || c === "|") {
      endCommand();
      i += 1;
      if (source[i] === c || (c === "|" && source[i] === "&")) i += 1;
    } else if (c === "(") {
      endCommand();
      i = nestedRead(i + 1);
    } else if (c === ")") {
      endCommand();
      i += 1;
    } else {
      begin(i);
      word += c;
      i += 1;
    }
  }
  endCommand();
  return { commands, end: source.length };

  /** Reads the redirection operator at `i`, and moves past it. */
  function readOperator() {
    for (const operator of OPERATORS) {
      if (source.startsWith(operator, i)) {
        i += operator.length;
        return operator;
      }
    }
    i += 1;
    return source[i - 1];
  }

  /** Reads a backtick substitution at `from`; returns where it ends. */
  function backticks(from) {
    let inner = "";
    let j = from + 1;
    while (j < source.length && source[j] !== "`") {
      if (source[j] === "\\" && j + 1 < source.length) {
        inner += source[j + 1];
        j += 2;
      } else {
        inner += source[j];
        j += 1;
      }
    }
    commands.push(...readScript(inner).commands);
    return j + 1;
  }
}

/** The last part of a path, lower-case, without `.exe`. */
function programName(word) {
  const name = word.split(/[\\/]/).pop() ?? "";
  return name.toLowerCase().replace(/\.exe$/, "");
}

/**
 * The words of `words` from the command itself on: without variable
 * assignments, shell keywords and the prefixes `sudo`, `env`, `command`
 * and `time`, with their own options.
 */
function withoutPrefixes(words) {
  let i = 0;
  while (i < words.length) {
    const word = words[i];
    const name = programName(word);
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word) || KEYWORDS.has(word)) {
      i += 1;
    } else if (name === "sudo" || name === "doas") {
      i += 1;
      while (i < words.length && words[i].startsWith("-")) {
        const option = words[i];
        i += 1;
        if (option === "--") break;
        if (/^-[ugCDhprtTU]$/.test(option)) i += 1;
      }
    } else if (name === "env") {
      i += 1;
      while (i < words.length && words[i].startsWith("-")) {
        const option = words[i];
        i += 1;
        if (option === "--") break;
        if (/^-[uCS]$/.test(option)) i += 1;
      }
    } else if (name === "command" || name === "time") {
      i += 1;
      while (i < words.length && /^-[pv]$/.test(words[i])) i += 1;
    } else {
      break;
    }
  }
  return words.slice(i);
}

/**
 * The script a shell runs with `-c`, as in `bash -lc '<script>'`, or
 * undefined when `args` has no `-c`.
 */
function shellScript(args) {
  let i = 0;
  let command = false;
  while (i < args.length && /^[-+]/.test(args[i])) {
    const option = args[i];
    i += 1;
    if (option === "--" || option === "-") break;
    if (
      option === "-o" ||
      option === "+o" ||
      option === "-O" ||
      option === "+O"
    ) {
      i += 1;
    } else if (/^-[A-Za-z]*c[A-Za-z]*$/.test(option)) {
      command = true;
    }
  }
  return command ? args[i] : undefined;
}

/**
 * The subcommand of a git command line and its arguments, past git's own
 * options; undefined when there is no subcommand.
 */
function gitSubcommand(args) {
  const folders = [];
  let i = 0;
  while (i < args.length && args[i].startsWith("-")) {
    const option = args[i];
    i += 1;
    if (option === "--") break;
    if (GIT_VALUE_OPTIONS.has(option)) {
      if (option === "-C" && i < args.length) folders.push(args[i]);
      i += 1;
    }
  }
  if (i >= args.length) return undefined;
  return { name: args[i], args: args.slice(i + 1), folders };
}

/**
 * What git prints for `args` in `folder`, trimmed; undefined when the
 * folder is not known, git fails or takes longer than two seconds.
 */
function askGit(folder, args) {
  if (folder === undefined) return undefined;
  try {
    const out = execFileSync("git", ["-C", folder, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
      windowsHide: true,
    }).trim();
    return out === "" ? undefined : out;
  } catch {
    return undefined;
  }
}

/** The branch checked out in `folder`, or undefined when git cannot say. */
function currentBranch(folder) {
  return askGit(folder, ["symbolic-ref", "--short", "-q", "HEAD"]);
}

/**
 * The default branches of `remote` as seen from `folder`: `main`,
 * `master`, and the branch `refs/remotes/<remote>/HEAD` names when the
 * clone records one.
 */
function defaultBranches(folder, remote) {
  const names = new Set(DEFAULT_BRANCHES);
  const head = askGit(folder, [
    "symbolic-ref",
    "--short",
    "-q",
    `refs/remotes/${remote}/HEAD`,
  ]);
  if (head !== undefined && head.startsWith(`${remote}/`)) {
    names.add(head.slice(remote.length + 1));
  }
  return names;
}

/**
 * The folder a `cd <dir>` leaves a command line in, from `folder`;
 * undefined when it cannot be told, as for `cd -` or a variable.
 */
function afterCd(folder, args) {
  const targets = args.filter((arg) => !/^-[LPe@]+$/.test(arg));
  if (targets.length === 0) return homedir();
  const target = targets[0];
  if (folder === undefined || targets.length > 1) return undefined;
  if (target === "-" || /[$`*?[\]{}]/.test(target)) return undefined;
  if (target === "~") return homedir();
  if (target.startsWith("~/")) return resolve(homedir(), target.slice(2));
  if (target.startsWith("~")) return undefined;
  return resolve(folder, target);
}

/**
 * Splits git subcommand arguments at `--` into options and the words that
 * are not options, keeping what follows `--` apart.
 */
function readArguments(args) {
  const dashes = args.indexOf("--");
  const before = dashes < 0 ? args : args.slice(0, dashes);
  const after = dashes < 0 ? [] : args.slice(dashes + 1);
  return {
    options: before.filter((arg) => arg.startsWith("-") && arg !== "-"),
    positional: before.filter((arg) => !arg.startsWith("-") || arg === "-"),
    afterDashes: after,
    hasDashes: dashes >= 0,
  };
}

/**
 * Whether `options` holds the long option `--name`, or a prefix of it
 * that git accepts as an abbreviation, with or without `=value`.
 */
function hasLong(options, name) {
  return options.some((option) => {
    if (!option.startsWith("--")) return false;
    const given = option.slice(2).split("=")[0];
    return given.length > 0 && name.startsWith(given);
  });
}

/**
 * Whether `options` holds the short option `-letter`, alone or combined
 * with others such as `-fd`. Letters after one in `withValue` are its
 * value, not options.
 */
function hasShort(options, letter, withValue = "") {
  return options.some((option) => {
    if (!/^-[A-Za-z0-9]/.test(option) || option.startsWith("--")) return false;
    for (const char of option.slice(1)) {
      if (char === letter) return true;
      if (withValue.includes(char)) return false;
    }
    return false;
  });
}

/**
 * The remote and the refspecs of a push: its words that are not options,
 * without the values of the options that take one.
 */
function pushTargets(args) {
  const dashes = args.indexOf("--");
  const before = dashes < 0 ? args : args.slice(0, dashes);
  const words = [];
  for (let i = 0; i < before.length; i += 1) {
    const arg = before[i];
    if (PUSH_VALUE_OPTIONS.has(arg)) i += 1;
    else if (!arg.startsWith("-")) words.push(arg);
  }
  if (dashes >= 0) words.push(...args.slice(dashes + 1));
  return { remote: words[0], refspecs: words.slice(1) };
}

/**
 * The branch a refspec pushes to, or undefined when it names no branch:
 * the part after `:`, or the whole refspec, with `HEAD` read as
 * `current` and without `refs/heads/`. A tag or another ref is no branch.
 */
function destinationBranch(refspec, current) {
  const colon = refspec.lastIndexOf(":");
  let name = colon < 0 ? refspec : refspec.slice(colon + 1);
  if (name === "HEAD" || name === "@") name = current;
  if (name === undefined || name === "") return undefined;
  if (name.startsWith("refs/heads/")) return name.slice("refs/heads/".length);
  return name.startsWith("refs/") ? undefined : name;
}

/** Why a push is blocked, or undefined. */
function push(args, folder) {
  const { options } = readArguments(args);
  const { remote, refspecs } = pushTargets(args);
  const forced =
    hasLong(options, "force") ||
    options.some((option) => /^--force-with-lease(=|$)/.test(option)) ||
    hasShort(options, "f", "o") ||
    refspecs.some((refspec) => refspec.startsWith("+"));
  if (forced) {
    return "it force-pushes, which can overwrite commits others have on the remote";
  }
  const deletes =
    hasLong(options, "delete") ||
    hasShort(options, "d", "o") ||
    refspecs.some((refspec) => refspec.startsWith(":") && refspec.length > 1);
  if (deletes) return "it deletes a branch or tag on the remote";
  const every =
    options.includes("--all") ||
    options.includes("--branches") ||
    options.includes("--mirror");
  if (every) {
    return "it pushes every branch, the default branch among them; push your own branch and open a pull request instead";
  }
  const defaults = defaultBranches(folder, remote ?? "origin");
  const current = currentBranch(folder);
  // Without a refspec git sends the checked-out branch, or with --tags
  // the tags alone.
  const destinations =
    refspecs.length > 0
      ? refspecs.map((refspec) => destinationBranch(refspec, current))
      : options.includes("--tags")
        ? []
        : [current];
  const branch = destinations.find(
    (name) => name !== undefined && defaults.has(name),
  );
  return branch === undefined
    ? undefined
    : `it pushes to the default branch ${branch}; push another branch and open a pull request instead`;
}

/** Why a reset is blocked, or undefined. */
function reset(args) {
  const { options } = readArguments(args);
  return hasLong(options, "hard")
    ? "it throws away uncommitted changes, which cannot be recovered"
    : undefined;
}

/** Why a clean is blocked, or undefined. */
function clean(args) {
  const { options } = readArguments(args);
  const force = hasLong(options, "force") || hasShort(options, "f", "e");
  const dryRun = hasLong(options, "dry-run") || hasShort(options, "n", "e");
  return force && !dryRun
    ? "it deletes untracked files, which cannot be recovered"
    : undefined;
}

/** Why a checkout is blocked, or undefined. */
function checkout(args) {
  const { positional, afterDashes } = readArguments(args);
  const paths =
    afterDashes.length > 0 ||
    positional.some((arg) => arg === "." || arg === "./");
  return paths
    ? "it overwrites files with their committed content, throwing away uncommitted changes"
    : undefined;
}

/** Why a restore is blocked, or undefined. */
function restore(args) {
  const { options } = readArguments(args);
  const staged = hasLong(options, "staged") || hasShort(options, "S", "s");
  const worktree = hasLong(options, "worktree") || hasShort(options, "W", "s");
  return staged && !worktree
    ? undefined
    : "it overwrites files in the working tree, throwing away uncommitted changes";
}

/** Why a branch command is blocked, or undefined. */
function branch(args) {
  const { options } = readArguments(args);
  const forceDelete =
    hasShort(options, "D", "u") ||
    ((hasLong(options, "delete") || hasShort(options, "d", "u")) &&
      (hasLong(options, "force") || hasShort(options, "f", "u")));
  return forceDelete
    ? "it deletes a branch even when its commits are not merged anywhere"
    : undefined;
}

/** Why a stash command is blocked, or undefined. */
function stash(args) {
  const action = args.find((arg) => !arg.startsWith("-"));
  return action === "drop" || action === "clear"
    ? "it deletes stashed changes, which cannot be recovered"
    : undefined;
}

/** Why a reflog command is blocked, or undefined. */
function reflog(args) {
  const action = args.find((arg) => !arg.startsWith("-"));
  return action === "expire"
    ? "it removes the reflog entries that recover lost commits"
    : undefined;
}

/** Why a gc is blocked, or undefined. */
function gc(args) {
  const { options } = readArguments(args);
  return options.includes("--prune=now")
    ? "it deletes unreachable commits at once, so they cannot be recovered"
    : undefined;
}

/** Why each blocked git subcommand is blocked, by subcommand. */
const SUBCOMMANDS = {
  push,
  reset,
  clean,
  checkout,
  restore,
  branch,
  stash,
  reflog,
  gc,
  "filter-branch": () => "it rewrites history",
};

/**
 * The blocked git commands in `source`, each as its text and why, looking
 * inside shells started with `-c` and inside `eval`.
 */
function blockedCommands(source, cwd, depth = 0) {
  const blocked = [];
  if (depth > 8) return blocked;
  let folder = cwd;
  for (const { words, text } of readScript(source).commands) {
    const [program, ...args] = withoutPrefixes(words);
    if (program === undefined) continue;
    const name = programName(program);
    if (SHELLS.has(name)) {
      const script = shellScript(args);
      if (script !== undefined) {
        blocked.push(...blockedCommands(script, folder, depth + 1));
      }
    } else if (name === "eval") {
      blocked.push(...blockedCommands(args.join(" "), folder, depth + 1));
    } else if (name === "cd") {
      folder = afterCd(folder, args);
    } else if (name === "pushd" || name === "popd") {
      folder = undefined;
    } else if (name === "git") {
      const subcommand = gitSubcommand(args);
      const check =
        subcommand === undefined
          ? undefined
          : Object.hasOwn(SUBCOMMANDS, subcommand.name)
            ? SUBCOMMANDS[subcommand.name]
            : undefined;
      const inFolder =
        subcommand === undefined || folder === undefined
          ? folder
          : resolve(folder, ...subcommand.folders);
      const why = check?.(subcommand.args, inFolder);
      if (why !== undefined) blocked.push({ text, why });
    }
  }
  return blocked;
}

/**
 * keelson hook on `before-shell-command`: blocks a command that holds a
 * git command from the lose-work set or a push to the default branch,
 * naming it and saying why; allows every other command.
 */
export default function blockDestructiveGit(input) {
  const command = input?.command;
  if (typeof command !== "string") return { decision: "allow" };
  const cwd = typeof input.cwd === "string" ? input.cwd : process.cwd();
  const blocked = blockedCommands(command, cwd);
  if (blocked.length === 0) return { decision: "allow" };
  const reasons = blocked.map(({ text, why }) => `\`${text}\`: ${why}`);
  return {
    decision: "block",
    reason: `git-guard blocked ${reasons.join("; ")}. Do not work around this block: if the person wants it, they can run it themselves.`,
  };
}
