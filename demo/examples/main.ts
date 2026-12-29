// The list of examples: chips that narrow the cards by import, and a search field over their text.
// Without this script the page shows every card, as it did before.

const ALL = "All";

const cards = [...document.querySelectorAll<HTMLElement>(".cards > .card")];
const importsOf = (card: HTMLElement) =>
  [...card.querySelectorAll(".meta code")].map((code) => code.textContent ?? "");

function countByImport(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const card of cards) {
    for (const name of importsOf(card)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return new Map([...counts].sort(([a], [b]) => a.localeCompare(b)));
}

function mountFilter(list: HTMLElement): void {
  const bar = document.createElement("div");
  bar.className = "filter";

  const chips = document.createElement("div");
  chips.className = "chips";
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "Show the examples of");

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Search the examples";
  search.setAttribute("aria-label", "Search the examples");

  const shown = document.createElement("p");
  shown.className = "shown";
  shown.setAttribute("role", "status");

  let picked = ALL;

  const apply = () => {
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const card of cards) {
      const text = (card.textContent ?? "").toLowerCase();
      const fits =
        (picked === ALL || importsOf(card).includes(picked)) &&
        words.every((word) => text.includes(word));
      card.hidden = !fits;
      if (fits) count++;
    }
    for (const chip of chips.querySelectorAll("button")) {
      chip.setAttribute("aria-pressed", String(chip.dataset.name === picked));
    }
    shown.textContent =
      count === cards.length
        ? ""
        : count === 0
          ? "No example fits. Try another word, or All."
          : `${count} of ${cards.length} examples`;
  };

  for (const [name, count] of [[ALL, cards.length] as const, ...countByImport()]) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.dataset.name = name;
    const label = document.createElement(name === ALL ? "span" : "code");
    label.textContent = name;
    const number = document.createElement("small");
    number.textContent = String(count);
    chip.append(label, " ", number);
    chip.addEventListener("click", () => {
      picked = name;
      apply();
    });
    chips.append(chip);
  }
  search.addEventListener("input", apply);

  bar.append(chips, search);
  list.before(bar, shown);
  apply();
}

const list = document.querySelector<HTMLElement>(".cards");
if (list) mountFilter(list);

export {};
