// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { GamePiece } from "../src/model/piece";
import { BasicPiece } from "../src/model/traits/BasicPiece";
import { Obscurable } from "../src/model/traits/Obscurable";
import { ReturnToDeck } from "../src/model/traits/ReturnToDeck";
import { setPieceEnvironment } from "../src/model/environment";
import { addPieceToDeck, drawFromDeck, instantiateDecks } from "../src/model/deck";
import type { DrawPileDef, MapDef } from "../src/vmod/buildfile";
import { parseBuildFile } from "../src/vmod/buildfile";

afterEach(() => setPieceEnvironment(null));

const ROOM_OBS = "obs;77,130;Room Back.png;Flip;GRoom Back.png;Unknown Room;player:";
const ROOM_PIECE = "piece;;;;Room A";

function roomPiece() {
  const obs = new Obscurable(ROOM_OBS);
  const piece = new GamePiece([obs, new BasicPiece(ROOM_PIECE)]);
  obs.setState("null;");
  return { obs, piece };
}

function deckWith(slotDef: string | null, over: Partial<DrawPileDef> = {}): MapDef {
  return {
    name: "Map",
    buttonName: "Map",
    boards: [],
    drawPiles: [{
      name: "Room Pile",
      mapName: "Map",
      x: 0,
      y: 0,
      width: 80,
      height: 80,
      drawFaceUp: false,
      faceDown: "Always",
      shuffle: "Never",
      shuffleCommand: "",
      color: null,
      owningBoard: null,
      slots: slotDef ? [{ name: "Room A", def: slotDef, width: 80, height: 80, gpid: "1" }] : [],
      ...over,
    }],
    layerOrder: [],
    losScale: 0,
  };
}

describe("Obscurable (obs;)", () => {
  it("parses the back mask and flips between face and back via its menu command", () => {
    setPieceEnvironment({ currentPlayerId: () => "P1" });
    const { obs, piece } = roomPiece();
    expect(obs.getProperty("ObscuredToOthers")).toBe("false");
    expect(piece.maskedView()).toBeNull();

    const flip = piece.keyCommands().find((c) => c.name === "Flip");
    expect(flip).toBeTruthy();
    expect(flip!.perform()).toBe(true);
    expect(obs.getProperty("ObscuredToOthers")).toBe("true");
    // Masked to others: owner sees the G-style image overlay and name suffix.
    expect(piece.maskedView()).toEqual({ image: "Room Back.png", overlay: true });
    expect(piece.localizedName()).toBe("Room A(Unknown Room)");
    // Deck face-down forces obs;="nobody": everyone sees the plain mask view.
    expect(piece.maskedView("nobody")).toEqual({ image: "Room Back.png", overlay: false });

    flip!.perform();
    expect(piece.maskedView()).toBeNull();
    expect(piece.localizedName()).toBe("Room A");
  });

  it("round-trips state and stores a saved obscuredBy value", () => {
    setPieceEnvironment({ currentPlayerId: () => "P1" });
    const { obs, piece } = roomPiece();
    obs.setState("P1;");
    expect(obs.getState()).toBe("P1;");
    expect(piece.maskedView()).toEqual({ image: "Room Back.png", overlay: true });
    obs.setState("P2;");
    // Hidden from this player (another owner): only the mask view is drawn.
    expect(obs.getProperty("Obscured")).toBe("true");
    expect(piece.maskedView()).toEqual({ image: "Room Back.png", overlay: false });
    expect(piece.localizedName()).toBe("Unknown Room");
  });

  it("ObscuredToOthers property clears/masks like Deck.pieceRemoved", () => {
    setPieceEnvironment({ currentPlayerId: () => "P1" });
    const { obs, piece } = roomPiece();
    piece.setObscuredToOthers(true);
    expect(obs.getProperty("ObscuredToOthers")).toBe("true");
    piece.setObscuredToOthers(false);
    expect(obs.getProperty("ObscuredToOthers")).toBe("false");
    expect(piece.maskedView()).toBeNull();
  });
});

describe("ReturnToDeck (return;)", () => {
  it("queues a fixed destination from the legacy version-0 encoding", () => {
    const ret = new ReturnToDeck("return;Discard;68,130;Stick;Select destination");
    const piece = new GamePiece([ret, new BasicPiece("piece;;;;Card")]);
    const cmd = piece.keyCommands().find((c) => c.name === "Discard");
    expect(cmd).toBeTruthy();
    cmd!.perform();
    expect(piece.pendingReturn).toEqual({
      deckSelect: false,
      deckName: "Stick",
      prompt: "Select destination",
    });
  });

  it("parses version 2 deckSelect/deckExpression fields", () => {
    const ret = new ReturnToDeck("return;Return to Deck;82,130;2x2;Select destination;;2;false;2x2");
    const piece = new GamePiece([ret, new BasicPiece("piece;;;;Room")]);
    const cmd = piece.keyCommands().find((c) => c.name === "Return to Deck");
    cmd!.perform();
    expect(piece.pendingReturn?.deckSelect).toBe(false);
    expect(piece.pendingReturn?.deckName).toBe("2x2");

    const choose = new ReturnToDeck("return;Put Away;82,130;;Pick one;;2;true;$BasicName$");
    const p2 = new GamePiece([choose, new BasicPiece("piece;;;;Card")]);
    p2.keyCommands().find((c) => c.name === "Put Away")!.perform();
    expect(p2.pendingReturn).toMatchObject({ deckSelect: true, prompt: "Pick one" });
  });
});

describe("Deck draw applies mask state like Deck.pieceRemoved", () => {
  it("masks a drawn piece when face down and drawFaceUp=false, unmasks when drawFaceUp=true", () => {
    setPieceEnvironment({ currentPlayerId: () => "P1" });
    const [deck] = instantiateDecks(deckWith(null, { faceDown: "Always", drawFaceUp: false }));
    const { piece } = roomPiece();
    addPieceToDeck(deck, piece);
    const drawn = drawFromDeck(deck);
    expect(drawn?.piece).toBe(piece);
    expect(piece.getProperty("ObscuredToOthers")).toBe("true");
    expect(piece.maskedView()).toEqual({ image: "Room Back.png", overlay: true });

    const [deck2] = instantiateDecks(deckWith(null, { faceDown: "Always", drawFaceUp: true }));
    const { piece: p2 } = roomPiece();
    addPieceToDeck(deck2, p2);
    expect(drawFromDeck(deck2)?.piece).toBe(p2);
    expect(p2.getProperty("ObscuredToOthers")).toBe("false");
  });
});

describe("buildfile: map background, BoardPicker default and DrawPile attrs", () => {
  it("parses backgroundcolor, setup board and full DrawPile context-menu fields", () => {
    const model = parseBuildFile(`<?xml version="1.0"?>
<VASSAL.build.GameModule name="M" version="1">
  <VASSAL.build.module.Map mapName="Table" backgroundcolor="153,0,0">
    <VASSAL.build.module.map.BoardPicker>
      <setup>TableBoardPicker\tTable Top\t0\t0</setup>
      <VASSAL.build.module.map.boardPicker.Board name="Table Top" color="51,102,0" width="1900" height="1200" reversible="false"/>
    </VASSAL.build.module.map.BoardPicker>
    <VASSAL.build.module.map.DrawPile name="Pile" x="10" y="20" width="80" height="100"
        faceDown="Via right-click Menu" drawFaceUp="false" shuffle="Via right-click Menu"
        allowMultiple="true" allowSelect="true" maxStack="4" reversible="true"
        faceUpMessage="Turn up" faceDownMessage="Turn down" shuffleCommand="Mix"
        reverseCommand="Flip Order" reshufflable="true" reshuffleCommand="Return to Deck"
        reshuffleTarget="Main" reshuffleMessage="returned to $deckName$" draw="true"/>
  </VASSAL.build.module.Map>
</VASSAL.build.GameModule>`);
    const m = model.maps[0];
    expect(m.backgroundColor).toBe("rgb(153,0,0)");
    expect(m.defaultBoard).toBe("Table Top");
    expect(m.boards[0]).toMatchObject({ name: "Table Top", color: "51,102,0", width: 1900, height: 1200 });
    expect(m.drawPiles[0]).toMatchObject({
      faceDown: "Via right-click Menu",
      shuffle: "Via right-click Menu",
      allowMultiple: true,
      allowSelect: true,
      maxStack: 4,
      reversible: true,
      faceUpMessage: "Turn up",
      faceDownMessage: "Turn down",
      shuffleCommand: "Mix",
      reverseCommand: "Flip Order",
      reshufflable: true,
      reshuffleCommand: "Return to Deck",
      reshuffleTarget: "Main",
      reshuffleMessage: "returned to $deckName$",
      drawOutline: true,
    });
  });
});
