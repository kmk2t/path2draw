import { mountDrawingApp } from "path2draw/ui";

const container = document.querySelector<HTMLElement>("#app")!;
mountDrawingApp(container);

// A look is a few variables on the container of the app. These four are examples to copy, not a
// part of path2draw. What a look leaves out stays as the app comes.
const LOOKS: Record<string, Record<string, string>> = {
  default: {},
  compact: {
    "--p2d-target": "28px",
    "--p2d-space": "3px",
    "--p2d-text": "12px",
    "--p2d-icon": "18px",
    "--p2d-radius": "6px",
    "--p2d-shadow": "0.6",
  },
  soft: {
    "--p2d-target": "40px",
    "--p2d-space": "5px",
    "--p2d-text": "14px",
    "--p2d-icon": "24px",
    "--p2d-radius": "18px",
    "--p2d-shadow": "2",
    "--p2d-weight": "500",
    "--p2d-accent": "#b4456b",
    "--p2d-accent-fg": "#ffffff",
  },
  flat: {
    "--p2d-radius": "0px",
    "--p2d-shadow": "0",
    "--p2d-weight": "500",
    // light-dark() gives one color to the light app and another to the dark one
    "--p2d-accent": "light-dark(#111111, #ffffff)",
    "--p2d-accent-fg": "light-dark(#ffffff, #111111)",
  },
};
// What the app uses when the variable is not set, for the place of each slider
const AS_IT_COMES: Record<string, string> = {
  "--p2d-target": "32",
  "--p2d-space": "4",
  "--p2d-text": "13",
  "--p2d-icon": "22",
  "--p2d-radius": "10",
  "--p2d-shadow": "1",
  "--p2d-motion": "1",
  "--p2d-weight": "600",
  "--p2d-accent": "#1971c2",
};
// Under a finger a control is 44px or more, so the looks leave --p2d-target alone there
const finger = matchMedia("(pointer: coarse)").matches;

const looks = [...document.querySelectorAll<HTMLButtonElement>("#looks [data-look]")];
const knobs = [...document.querySelectorAll<HTMLInputElement>("#knobs [data-name]")];
const css = document.querySelector<HTMLElement>("#css")!;
const status = document.querySelector<HTMLElement>("#status")!;
let variables: Record<string, string> = {};

// White or near black, whichever is easier to read on the accent color (WCAG contrast)
function readableOn(hex: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.05 ? "#ffffff" : "#111111";
}

function show(look?: string) {
  for (const knob of knobs) container.style.removeProperty(knob.dataset.name!);
  container.style.removeProperty("--p2d-accent-fg");
  for (const [name, value] of Object.entries(variables)) container.style.setProperty(name, value);
  for (const knob of knobs) {
    const name = knob.dataset.name!;
    const value = variables[name];
    const number = value?.startsWith("#") ? value : value && String(Number.parseFloat(value));
    // a color that is not #rrggbb (light-dark() of the flat look) cannot be in a color field
    knob.value = number && number !== "NaN" ? number : AS_IT_COMES[name]!;
    knob.previousElementSibling!.textContent = value ?? "not set";
  }
  for (const button of looks)
    button.setAttribute("aria-pressed", String(button.dataset.look === look));
  const lines = Object.entries(variables).map(([name, value]) => `  ${name}: ${value};`);
  css.textContent = lines.length
    ? `#app {\n${lines.join("\n")}\n}`
    : "/* No variable is set: the app as it comes. */";
  status.textContent = "";
}

for (const button of looks) {
  button.addEventListener("click", () => {
    const look = button.dataset.look!;
    variables = { ...LOOKS[look] };
    if (finger) delete variables["--p2d-target"];
    show(look);
  });
}
for (const knob of knobs) {
  knob.addEventListener("input", () => {
    const name = knob.dataset.name!;
    variables = { ...variables, [name]: knob.value + knob.dataset.unit! };
    if (name === "--p2d-accent") variables["--p2d-accent-fg"] = readableOn(knob.value);
    show();
  });
}
document.querySelector("#copy")!.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(css.textContent ?? "");
    status.textContent = "Copied.";
  } catch {
    status.textContent = "Could not copy. Select the CSS and copy it by hand.";
  }
});
show("default");
