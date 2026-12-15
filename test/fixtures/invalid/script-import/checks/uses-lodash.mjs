import { join } from "node:path";
import { readFileSync } from "fs";
import _ from "lodash";

export default function check() {
  return _.isEmpty(join("a")) ? [] : [];
}
