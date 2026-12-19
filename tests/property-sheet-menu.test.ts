import { describe, expect, it } from "vitest";
import { GamePiece } from "../src/model/piece";
import { BasicPiece } from "../src/model/traits/BasicPiece";
import { PropertySheet } from "../src/model/traits/PropertySheet";
import { Labeler } from "../src/model/traits/Labeler";
import { buildPiece } from "../src/vmod/piece-type";
import { groupSubMenus } from "../src/ui/ContextMenu";

/**
 * Regression: `propertysheet;` was missing from the trait registry, so a
 * module's Property Sheet + SubMenu prototype produced an empty (disabled)
 * submenu — the form never opened. Mirrors the stock encoding shape:
 * propertysheet;definition;menuName;launchKey;commitStyle;rgb;launchKeyStroke;description
 */
describe("propertysheet; trait registration and menu grouping", () => {
  const TYPE =
    "propertysheet;0Name~3Commander~2Section~1;Sheet;;0;238;238;238;80,130;Description";

  it("builds a named menu command (not an UnknownTrait no-op)", () => {
    const sheet = new PropertySheet(TYPE);
    sheet.setState("Alice~0/1~");
    const piece = new GamePiece([sheet, new BasicPiece("piece;K;D;;Squad")]);
    const cmds = piece.keyCommands();
    expect(cmds.some((c) => c.name === "Sheet")).toBe(true);
    expect(piece.getProperty("Name")).toBe("Alice");
    // Tick fields expose the pre-slash value as the piece property.
    expect(piece.getProperty("Commander")).toBe("0");
  });

  it("a submenu claims the sheet's row (Java MenuDisplayer grouping)", () => {
    // Full `+/id/type/state` prototype shape, submenu lists the sheet command.
    const proto =
      "+/null/propertysheet;0Name~3Commander~2Section;Sheet;;0;238;238;238;80,130;" +
      "\tsubmenu;Other;Sheet;\\\tpiece;;;;" +
      "/\tAlice~0/1~Unknown";
    const piece = buildPiece(proto);
    const entries = groupSubMenus(piece.keyCommands());
    const other = entries.find((e) => e.cmd.name === "Other");
    expect(other?.children?.map((c) => c.cmd.name)).toContain("Sheet");
  });
});

/**
 * Regression: labels rendered with a hardcoded dark box + white text. Java
 * Labeler paints textFg (default black) and fills a background ONLY when the
 * module set textBg — empty means a transparent overlay.
 */
describe("Labeler styling (Java textBg/textFg/font)", () => {
  // label;<key>;<menu>;fontSize;textBg;textFg;<placement...>;...
  const FULL =
    "label;;;9;;255,255,0;c;21;c;19;b;r;$pieceName$;Monospaced;1;0;;Status;false";

  it("keeps the module colours and font; empty textBg means no background", () => {
    const labeler = new Labeler(FULL);
    const style = labeler.labelStyle()!;
    expect(style.textFg).toBe("rgb(255, 255, 0)");
    expect(style.textBg).toBeUndefined(); // transparent, like Java nextColor(null)
    expect(style.fontSize).toBe(9);
    expect(style.fontFamily).toBe("Monospaced");
    expect(style.fontStyle).toBe(1); // bold
  });

  it("defaults: no background, black text (Java Color.black)", () => {
    const style = new Labeler("label;76,130;Label").labelStyle()!;
    expect(style.textBg).toBeUndefined();
    expect(style.textFg).toBe("#000000");
  });

  it("an explicit textBg survives as a CSS colour", () => {
    const style = new Labeler("label;;;10;0,0,0;255,255,255;c;0;c;0;b;c;$pieceName$;Dialog;0;0;;L;false")
      .labelStyle()!;
    expect(style.textBg).toBe("rgb(0, 0, 0)");
    expect(style.textFg).toBe("rgb(255, 255, 255)");
  });

  it("labelViews carries the style through to the renderer", () => {
    const labeler = new Labeler(FULL);
    labeler.setState("2");
    const piece = new GamePiece([labeler, new BasicPiece("piece;K;D;;Squad")]);
    const views = piece.labelViews();
    expect(views).toHaveLength(1);
    expect(views[0].text).toBe("2");
    expect(views[0].style?.textFg).toBe("rgb(255, 255, 0)");
  });
});