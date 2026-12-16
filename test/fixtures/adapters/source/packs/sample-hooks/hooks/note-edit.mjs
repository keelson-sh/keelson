import { basename } from "node:path";

export default function noteEdit(input) {
  const names = input.files.map((file) => basename(file));
  return { decision: "feedback", message: `Edited: ${names.join(", ")}` };
}
