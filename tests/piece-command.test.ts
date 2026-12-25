import { describe, expect, it } from "vitest";
import { GamePiece } from "../src/model/piece";
import { TriggerAction } from "../src/model/traits/TriggerAction";
import { DynamicProperty } from "../src/model/traits/DynamicProperty";

/**
 * Menu invocation parity with Java KeyCommand.actionPerformed: the row's
 * keystroke is fired at the whole piece, so a macro row with no action keys
 * still activates an unnamed DynamicProperty command bound to the same
 * NamedKeyStroke (the pattern behind status/stance submenus).
 */
describe("piece.performCommand", () => {
  function build(): GamePiece {
    const macro = new TriggerAction("macro;;SetStatus;57345,0,SetStatus;;;;false;;;counted;;;;false;;1;1");
    const prop = new DynamicProperty("PROP;StatusID;true,1,10,false;:57345\\,0\\,SetStatus:P\\,2;");
    prop.setState("1");
    return new GamePiece([macro, prop]);
  }

  it("fires a menu row's NamedKeyStroke across the piece", () => {
    const piece = build();
    const row = piece.keyCommands().find((c) => c.name === "SetStatus");
    expect(row).toBeDefined();
    expect(piece.getProperty("StatusID")).toBe("1");

    piece.performCommand(row!);
    expect(piece.getProperty("StatusID")).toBe("2");
  });

  it("still reaches a command bound to the same stroke (macro filter gates only the macro)", () => {
    // Java: the menu fires the keystroke at the whole piece. The TriggerAction's
    // property filter only prevents its own action keys; an independent
    // DynamicProperty bound to the same NamedKeyStroke reacts anyway.
    const macro = new TriggerAction("macro;;SetStatus;57345,0,SetStatus;StatusID = 9;;;false;;;counted;;;;false;;1;1");
    const prop = new DynamicProperty("PROP;StatusID;true,1,10,false;:57345\\,0\\,SetStatus:P\\,2;");
    prop.setState("1");
    const piece = new GamePiece([macro, prop]);
    const row = piece.keyCommands().find((c) => c.name === "SetStatus")!;
    piece.performCommand(row);
    expect(piece.getProperty("StatusID")).toBe("2");
  });
});
