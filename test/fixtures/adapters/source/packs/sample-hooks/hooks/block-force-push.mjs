export default function blockForcePush(input) {
  return /git push .*--force/.test(input.command)
    ? { decision: "block", reason: "git push --force is blocked by sample-hooks." }
    : { decision: "allow" };
}
