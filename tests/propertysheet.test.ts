import { describe, expect, it } from "vitest";
import { GamePiece } from "../src/model/piece";
import { BasicPiece } from "../src/model/traits/BasicPiece";
import { Labeler } from "../src/model/traits/Labeler";
import { PropertySheet } from "../src/model/traits/PropertySheet";

// Stock PropertySheet encoding: definition;menuName;launchChar;commitStyle;
// red;green;blue;launchKeyStroke;description. Definition fields are
// `<typeDigit><name>` joined by `~`; state values follow the same order.
const TYPE = "propertysheet;0Name~0Rank~3Ticks~2Notes~1Details;Sheet;;1;238;238;238;80,130;Description";
const STATE = "Alice~Captain~3/5~Label only~Line1|Line2";

describe("PropertySheet (propertysheet;)", () => {
  it("exposes each definition field as a piece property", () => {
    const sheet = new PropertySheet(TYPE);
    const piece = new GamePiece([sheet, new BasicPiece("piece;K;D;;Squad")]);
    sheet.setState(STATE);

    expect(piece.getProperty("Name")).toBe("Alice");
    expect(piece.getProperty("Rank")).toBe("Captain");
    // Tick fields store `ticks/max`; the property value is the part before `/`.
    expect(piece.getProperty("Ticks")).toBe("3");
    expect(piece.getProperty("Notes")).toBe("Label only");
    // Multi-line state uses `|` as the stored line delimiter.
    expect(piece.getProperty("Details")).toBe("Line1|Line2");
    expect(piece.getProperty("Unknown")).toBeNull();
  });

  it("round-trips its raw state and parses the menu key command", () => {
    const sheet = new PropertySheet(TYPE);
    sheet.setState(STATE);
    expect(sheet.getState()).toBe(STATE);

    const piece = new GamePiece([sheet, new BasicPiece("piece;K;D;;Squad")]);
    const cmds = sheet.keyCommands(piece);
    expect(cmds).toHaveLength(1);
    expect(cmds[0].name).toBe("Sheet");
    expect(cmds[0].stroke).toMatchObject({ code: 80, ctrl: true });
  });

  it("resolves sheet props inside BeanShell label expressions", () => {
    const sheet = new PropertySheet(TYPE);
    sheet.setState(STATE);
    const label = new Labeler(
      "label;;;9;;0,0,0;c;21;c;19;b;r;$pieceName$;Monospaced;1;0;;Status;false",
    );
    label.setState('{Name + " (" + Rank + ") " + Ticks}');
    const piece = new GamePiece([label, sheet, new BasicPiece("piece;K;D;;Squad")]);
    expect(piece.labels()).toEqual(["Alice (Captain) 3"]);
  });
});
