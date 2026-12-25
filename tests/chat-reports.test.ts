import { afterEach, describe, expect, it } from "vitest";
import { GamePiece, type Trait } from "../src/model/piece";
import { BasicPiece } from "../src/model/traits/BasicPiece";
import { Labeler } from "../src/model/traits/Labeler";
import { Embellishment } from "../src/model/traits/Embellishment";
import { ReportState } from "../src/model/traits/ReportState";
import { setPieceEnvironment } from "../src/model/environment";
import { mapCreateReport, mapMoveReport, resolveMapFormats } from "../src/model/map-report";
import { keyStrokeFromChar } from "../src/model/keystroke";
import { geoGridDef } from "../src/vmod/hexgrid";
import type { MapDef } from "../src/vmod/buildfile";

afterEach(() => setPieceEnvironment(null));

function map(extra: Partial<MapDef> = {}): MapDef {
  return {
    name: "Test Map",
    buttonName: "Map",
    boards: [],
    drawPiles: [],
    layerOrder: [],
    losScale: 0,
    ...extra,
  };
}

function pieceWith(...traits: Trait[]): GamePiece {
  return new GamePiece(traits);
}

const STANCE_LABEL_TYPE =
  "label;;Change label;10;;0,0,0;t;0;c;0;b;c;$EnteredName$ $pieceName$;Dialog;0;0;TextLabel;Label description;true";
const LABEL_ONLY_TYPE =
  "label;;Change;10;;0,0,0;t;0;c;0;b;c;$label$;Dialog;0;0;TextLabel;;false";

describe("Labeler nameFormat / getLocalizedName", () => {
  it("evaluates alwaysUseFormat with $pieceName$ and empty property refs omitted", () => {
    const label = new Labeler(STANCE_LABEL_TYPE);
    label.setState("");
    const piece = pieceWith(label, new BasicPiece("piece;K;D;;Squad"));
    // `$EnteredName$` is empty -> Java localized format yields a leading space.
    expect(piece.localizedName()).toBe(" Squad");
  });

  it("uses the inner name when the label is empty and alwaysUseFormat is false", () => {
    const label = new Labeler("label;;Change;10;;0,0,0;t;0;c;0;b;c;x $pieceName$;Dialog;0;0;TextLabel;;false");
    label.setState("");
    const piece = pieceWith(label, new BasicPiece("piece;K;D;;Squad"));
    expect(piece.localizedName()).toBe("Squad");
    label.setState("7");
    expect(piece.localizedName()).toBe("x Squad");
  });

  it("composes Embellishment + prefix/suffix level names (Embellishment.getName)", () => {
    const emb = new Embellishment(
      "emb2;Activate;128;A;;128;;;128;;;;1;false;0;0;stand.png,crouch.png;+ (stand),+ (crouch);false;Stance;;;false;;1;1;true;;;;;1.0",
    );
    emb.setState("1");
    const piece = pieceWith(emb, new BasicPiece("piece;K;D;;Squad"));
    expect(piece.localizedName()).toBe("Squad (stand)");
    emb.setState("2");
    expect(piece.localizedName()).toBe("Squad (crouch)");
  });
});

describe("Map report formats (MovementReporter)", () => {
  it("uses explicit create/move formats with reported properties only", () => {
    const m = map({
      createFormat: "{pieceName+\" created in \"+location + _Level}",
      moveWithinFormat: "{pieceName+\" moves \"+previousLocation+\" -> \"+location+\" *\"}",
      onlyReportChangedLocation: false,
    });
    // An unnamed emb2 exposes _Level on the piece, but Map formats resolve
    // against the Map source (not the piece), so _Level is empty in Java.
    const emb = new Embellishment(
      "emb2;Activate;128;A;;128;;;128;;;;1;false;0;0;plate.png;;false;;;false;;1;1;true;;;;;1.0",
    );
    emb.setState("1");
    const piece = pieceWith(emb, new BasicPiece("piece;K;D;;Squad"));
    expect(mapCreateReport(piece, m, "A1")).toBe("* Squad created in A1");
    expect(mapMoveReport(piece, m, { fromLocation: "A1", toLocation: "A2" }))
      .toBe("* Squad moves A1 -> A2 *");
    // onlyReportChangedLocation=false reports same-hex moves too.
    expect(mapMoveReport(piece, m, { fromLocation: "A1", toLocation: "A1" }))
      .toBe("* Squad moves A1 -> A1 *");
  });

  it("skips same-location moves when onlyReportChangedLocation is true", () => {
    const m = map({
      moveWithinFormat: "{pieceName+\" moves \"+previousLocation+\" -> \"+location}",
      onlyReportChangedLocation: true,
    });
    const piece = pieceWith(new BasicPiece("piece;K;D;;Chit"));
    expect(mapMoveReport(piece, m, { fromLocation: "A1", toLocation: "A1" })).toBeNull();
    expect(mapMoveReport(piece, m, { fromLocation: "A1", toLocation: "A2" })).toBe("* Chit moves A1 -> A2");
  });

  it("applies Java default format rules from the first board grid/numbering", () => {
    // No boards declared: defaults apply.
    const emptyBoards = map();
    const f0 = resolveMapFormats(emptyBoards);
    expect(f0.createFormat).toBe("$pieceName$ created in $location$ *");
    expect(f0.moveWithinFormat).toBe("$pieceName$ moves $previousLocation$ → $location$ *");
    expect(f0.moveToFormat).toBe("$pieceName$ moves $previousLocation$ → $location$ *");

    // Board with a grid but no HexGridNumbering: create default blank,
    // moveWithin/moveTo defaults allowed (Map.get*Format conditions).
    const gridNoNumbering = map({
      boards: [{ name: "B", image: "", reversible: false, grid: geoGridDef() }],
    });
    const f1 = resolveMapFormats(gridNoNumbering);
    expect(f1.createFormat).toBe("");
    expect(f1.moveWithinFormat).toBe("$pieceName$ moves $previousLocation$ → $location$ *");
    expect(f1.moveToFormat).toBe("$pieceName$ moves $previousLocation$ → $location$ *");

    // Board without a grid: all three movement/creation defaults blank.
    const noGrid = map({ boards: [{ name: "B", image: "", reversible: false }] });
    const f2 = resolveMapFormats(noGrid);
    expect(f2.createFormat).toBe("");
    expect(f2.moveWithinFormat).toBe("");
    expect(f2.moveToFormat).toBe("");
  });

  it("wraps ReportState output with the map changeFormat (default $message$)", () => {
    const m = map({ changeFormat: "[$message$]" });
    setPieceEnvironment({
      mapName: () => m.name,
      locationName: () => "A1",
      changeFormat: (_, noSuppress) => {
        const cf = resolveMapFormats(m).changeFormat;
        return noSuppress || true ? cf : "";
      },
    });
    const rs = new ReportState("report;66\\,130;hello;;;;false");
    const piece = pieceWith(rs, new BasicPiece("piece;K;D;;Squad"));
    piece.dispatch(keyStrokeFromChar("B", 128));
    expect(piece.pendingReports).toEqual(["* [hello]"]);
  });
});

describe("ReportState Java-faithful behavior", () => {
  it("runs inner traits first and snapshots old localized name", () => {
    setPieceEnvironment({ mapName: () => "Test Map", locationName: () => "A1" });
    const label = new Labeler(LABEL_ONLY_TYPE);
    label.setState("Old");
    const renamer: Trait = {
      id: "test-rename;",
      setState() {},
      getState() { return ""; },
      keyCommands: () => [{
        name: "",
        stroke: keyStrokeFromChar("B", 128),
        perform: () => { label.setState("New"); return true; },
      }],
    };
    const rs = new ReportState("report;66\\,130;{oldPieceName+\">\"+newPieceName};;;;false");
    const piece = pieceWith(rs, renamer, label, new BasicPiece("piece;K;D;;Squad"));
    piece.dispatch(keyStrokeFromChar("B", 128));
    expect(piece.pendingReports).toEqual(["* Old>New"]);
  });

  it("exposes menuCommand and only reports on matching key strokes", () => {
    setPieceEnvironment({ mapName: () => "Test Map", locationName: () => "A1" });
    const stand: Trait = {
      id: "test-stand;",
      setState() {},
      getState() { return ""; },
      keyCommands: () => [{ name: "Stand", stroke: keyStrokeFromChar("B", 128), perform: () => true }],
    };
    const rs = new ReportState("report;66\\,130;{menuCommand};;;;false");
    const piece = pieceWith(rs, stand, new BasicPiece("piece;K;D;;Squad"));
    piece.dispatch(keyStrokeFromChar("X", 128));
    expect(piece.pendingReports).toEqual([]);
    piece.dispatch(keyStrokeFromChar("B", 128));
    expect(piece.pendingReports).toEqual(["* Stand"]);
  });

  it("omits unresolved $refs on localized evaluation", () => {
    setPieceEnvironment({ mapName: () => "Test Map", locationName: () => "A1" });
    const rs = new ReportState("report;66\\,130;$location$: $newPieceName$;;;;false");
    const piece = pieceWith(rs, new BasicPiece("piece;K;D;;Squad"));
    piece.dispatch(keyStrokeFromChar("B", 128));
    expect(piece.pendingReports).toEqual(["* A1: Squad"]);
  });
});
