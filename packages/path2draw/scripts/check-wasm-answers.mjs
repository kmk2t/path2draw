// Compares what the modules answer for random input with what they answered before, which is in
// crates/<crate>/tests/answers/ as a hash of each input and one of its answer. The first ones were
// written when the same was still computed in JavaScript too, and was equal.
// After a change that is meant to give other answers: node scripts/check-wasm.mjs --record
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import fc from "fast-check";

const SEED = 1;
const records = process.argv.includes("--record");

const hashOf = (bytes) => createHash("sha256").update(bytes).digest("hex").slice(0, 10);
const textOf = (value) =>
  JSON.stringify(value, (_, one) => (ArrayBuffer.isView(one) ? hashOf(one) : one)) ?? "";

/** `file`: its place in crates/, without the ending */
export async function checkAnswers(file, arbitrary, numRuns, answerOf) {
  const path = resolve(import.meta.dirname, "../../../crates", `${file}.txt`);
  const inputs = fc.sample(arbitrary, { numRuns, seed: SEED });
  const lines = [];
  for (const input of inputs) {
    // Before the answer: what is asked for can write into it
    const asked = hashOf(textOf(input));
    lines.push(`${asked} ${hashOf(textOf(await answerOf(input)))}`);
  }
  if (records) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${lines.join("\n")}\n`);
    return;
  }
  const before = existsSync(path) ? readFileSync(path, "utf8").trimEnd().split("\n") : [];
  const others = lines.flatMap((line, i) => (line === before[i] ? [] : [i]));
  if (others.length === 0 && before.length === lines.length) return;
  const [first = 0] = others;
  const isOtherInput = lines[first]?.split(" ")[0] !== before[first]?.split(" ")[0];
  throw new Error(
    isOtherInput
      ? `${file}: the random input is another than before, as after an update of fast-check or a change of the check. Record the answers again with crates/ as it is on main`
      : `${file}: ${others.length} of ${lines.length} answers are others than before. The first is for ${textOf(inputs[first]).slice(0, 2000)}`,
  );
}
