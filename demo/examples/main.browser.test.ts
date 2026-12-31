import { describe, expect, it } from "vitest";
import { cdp, server, userEvent } from "vitest/browser";
import { $, openPage } from "../testing/page.ts";
import { later } from "../testing/ui.ts";
import html from "./index.html?raw";

const cards = () => [...document.querySelectorAll<HTMLElement>(".cards > .card")];
const shownCards = () => cards().filter((card) => card.checkVisibility());
const chip = (name: string) => $<HTMLButtonElement>(`.chips button[data-name="${name}"]`);
const search = () => $<HTMLInputElement>('.filter input[type="search"]');

// A module runs once for each address, and every test needs the page anew
const VISITS = [
  () => import("./main.ts"),
  () => import("./main.ts?visit-2"),
  () => import("./main.ts?visit-3"),
  () => import("./main.ts?visit-4"),
  () => import("./main.ts?visit-5"),
];
let visits = 0;
async function openList(): Promise<void> {
  openPage(html);
  const visit = VISITS[visits++];
  if (!visit) throw new Error("add a visit to VISITS for this test");
  await visit();
}

describe("the list of examples", () => {
  it.runIf(server.browser === "chromium")(
    "tells the pressed chip from the others in forced colors, and shows the edges",
    async () => {
      const emulate = (value: "active" | "none") =>
        cdp().send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value }] });
      await emulate("active");
      later(() => void emulate("none"));
      await openList();
      const look = (element: Element) => getComputedStyle(element);
      expect(look(chip("All")).backgroundColor).not.toBe(look(chip("path2draw")).backgroundColor);
      for (const element of [chip("path2draw"), search(), cards()[0] as HTMLElement]) {
        expect(look(element).borderTopStyle).toBe("solid");
      }
      const buttons = document.createElement("div");
      buttons.innerHTML =
        '<button class="button" aria-pressed="true">A</button><button class="button" aria-pressed="false">B</button>';
      document.body.append(buttons);
      const [on, off] = [...buttons.children].map((each) => look(each).backgroundColor);
      expect(on).not.toBe(off);
    },
  );

  it("shows every card at first, with All pressed and each import's count on its chip", async () => {
    await openList();
    expect(shownCards()).toHaveLength(cards().length);
    expect(chip("All").getAttribute("aria-pressed")).toBe("true");
    expect(chip("All").textContent).toBe(`All ${cards().length}`);
    for (const name of ["path2draw", "path2draw/ui", "path2draw/room"]) {
      const withImport = cards().filter((card) =>
        [...card.querySelectorAll(".meta code")].some((code) => code.textContent === name),
      );
      expect(chip(name).textContent).toBe(`${name} ${withImport.length}`);
    }
    expect($("[role=status]").checkVisibility()).toBe(false);
  });

  it("keeps only the cards of the import whose chip is pressed, and All brings the rest back", async () => {
    await openList();
    chip("path2draw/room").click();
    expect(shownCards().map((card) => card.querySelector("h2")?.textContent)).toEqual([
      "Draw with someone else",
    ]);
    expect(chip("path2draw/room").getAttribute("aria-pressed")).toBe("true");
    expect(chip("All").getAttribute("aria-pressed")).toBe("false");
    expect($("[role=status]").textContent).toBe(`1 of ${cards().length} examples`);

    chip("All").click();
    expect(shownCards()).toHaveLength(cards().length);
  });

  it("searches the titles and the descriptions, every word, whatever the case", async () => {
    await openList();
    await userEvent.fill(search(), "SIGNATURE send");
    expect(shownCards().map((card) => card.querySelector("h2")?.textContent)).toEqual([
      "Sign and send",
    ]);
  });

  it("searches within the pressed chip, and says so when nothing fits", async () => {
    await openList();
    chip("path2draw/room").click();
    await userEvent.fill(search(), "signature");
    expect(shownCards()).toHaveLength(0);
    expect($("[role=status]").textContent).toBe("No example fits. Try another word, or All.");

    await userEvent.clear(search());
    expect(shownCards()).toHaveLength(1);
  });
});
