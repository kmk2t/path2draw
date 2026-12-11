import { describe, expect, it } from "vitest";
import {
  around,
  blue,
  button,
  fire,
  frames,
  page,
  QUICK_START_PAGE,
} from "../../testing/docs-page.ts";

describe("recipes", () => {
  it("edit-path-data: the field shows the d of the pressed shape, a good d reshapes it, a wrong d says why and changes nothing", async () => {
    page(
      `${QUICK_START_PAGE}<textarea id="d"></textarea><p id="error"></p><button id="apply">Apply</button>`,
    );
    const field = document.querySelector("#d") as HTMLTextAreaElement;
    const message = document.querySelector("#error") as HTMLElement;
    await import("./edit-path-data.ts");
    await frames();
    const inTriangle = [270, 130] as const;
    const inLowerLeft = [150, 225] as const;
    const apply = async (d: string) => {
      field.value = d;
      button("apply").click();
      await frames();
    };

    button("apply").click();
    expect(message.textContent).toBe("");

    fire("pointerdown", ...inTriangle);
    fire("pointerup", ...inTriangle);
    await frames();
    expect(field.value).toBe("M100 100L300 100L300 250Z");
    expect(around(...inLowerLeft).some(blue)).toBe(false);

    await apply("M100 100L300 100L300 250L100 250Z");
    expect(message.textContent).toBe("");
    expect(around(...inLowerLeft).some(blue)).toBe(true);
    expect(field.value).toBe("M100 100L300 100L300 250L100 250Z");

    await apply("M 0 0 L x");
    expect(message.textContent).not.toBe("");
    expect(around(...inLowerLeft).some(blue)).toBe(true);
  });
});
