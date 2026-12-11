import { draw, isValidationError } from "path2draw";

const canvas = document.querySelector<HTMLCanvasElement>("#board")!;
const drawing = draw(canvas, { width: 800, height: 600 });

try {
  drawing.add("M 0 0 L x"); // not valid path data
} catch (error) {
  if (!isValidationError(error)) throw error;
  const [issue] = error.issues; // typed: readonly ValidationIssue[]
  console.log(issue?.path, issue?.code, issue?.offset, issue?.message); // "d", "invalid_path", 8, why
}
console.log(drawing.paths.length); // 0: nothing was written
