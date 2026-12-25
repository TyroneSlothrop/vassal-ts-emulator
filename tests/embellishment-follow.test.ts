import { describe, expect, it } from "vitest";
import { Embellishment } from "../src/model/traits/Embellishment";
import { GamePiece } from "../src/model/piece";
import { BasicPiece } from "../src/model/traits/BasicPiece";

/**
 * Embellishment followProperty (Java Embellishment.checkPropertyLevel):
 * a plain token is a property NAME; only a `{…}` token is a BeanShell
 * expression. Both drive the visible level — the mechanism behind
 * multi-level overlays and stance layers.
 */

function lookupFrom(props: Record<string, string>) {
  return (key: string) => props[key] ?? null;
}

/** A layer with two levels: the image at level 1, blank at level 2. */
function statusLayer(): Embellishment {
  return new Embellishment(
    "emb2;;128;A;;128;;;128;;;;1;false;0;0;mark.png,;+ [mark],;false;Mark;;;true;{((StatusID == 2) ? 1 : 2)};1;1;true;;;;;1.0;;true",
  );
}

describe("Embellishment followProperty", () => {
  it("reads a plain property name (not treated as a literal string)", () => {
    const layer = new Embellishment(
      "emb2;;128;A;;128;;;128;;;;1;false;0;0;one.png,two.png,three.png;+ 1,+ 2,+ 3;false;Stance;;;true;StanceID;1;1;true;;;;;1.0;;true",
    );
    layer.setState("1");
    const props = { StanceID: "3" };
    layer.evaluateLevel(lookupFrom(props));
    expect(layer.layerImages().map((l) => l.name)).toEqual(["three.png"]);
  });

  it("evaluates a ternary expression and hides the blank level by default", () => {
    const layer = statusLayer();
    layer.setState("1");
    // Status 1 is "healthy": the expression yields level 2, which is blank.
    layer.evaluateLevel(lookupFrom({ StatusID: "1" }));
    expect(layer.layerImages()).toEqual([]);

    // Status 2 activates level 1 (the overlay image).
    layer.evaluateLevel(lookupFrom({ StatusID: "2" }));
    expect(layer.layerImages().map((l) => l.name)).toEqual(["mark.png"]);
  });

  it("ignores Activate when alwaysActive is set (Java myGetKeyCommands guard)", () => {
    // Same stock encoding, only the alwaysActive flag (after version) differs.
    const type = (alwaysActive: boolean) =>
      `emb2;Activate;128;A;;128;;;128;;;;1;false;0;0;t1.png;+one;true;L;;;false;;1;1;${alwaysActive};;;;;1.0`;
    const commands = (alwaysActive: boolean) => {
      const layer = new Embellishment(type(alwaysActive));
      layer.setState("1");
      return new GamePiece([layer, new BasicPiece("piece;K;D;;Squad")])
        .keyCommands()
        .filter((c) => c.name === "Activate");
    };
    expect(commands(true)).toEqual([]);
    expect(commands(false)).toHaveLength(1);
  });

  it("falls back to firstLevelValue when the property is missing", () => {
    const layer = statusLayer();
    layer.setState("2");
    layer.evaluateLevel(lookupFrom({}));
    expect(layer.layerImages()).toEqual([]);
  });
});
