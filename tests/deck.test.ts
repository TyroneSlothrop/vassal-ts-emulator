import { describe, expect, it } from "vitest";
import type { DrawPileDef, MapDef } from "../src/vmod/buildfile";
import {
  addPieceToDeck,
  drawFromDeck,
  instantiateDecks,
  reverseDeck,
  shuffleDeck,
  transferDeckContents,
} from "../src/model/deck";
import { buildPiece } from "../src/vmod/piece-type";

function pile(over: Partial<DrawPileDef> = {}): DrawPileDef {
  return {
    name: "Blue Chits",
    mapName: "Side Table",
    x: 80,
    y: 100,
    width: 90,
    height: 90,
    drawFaceUp: false,
    faceDown: "Always",
    shuffle: "Always",
    shuffleCommand: "",
    color: null,
    owningBoard: null,
    slots: [
      { name: "Chit A", def: "+/null/piece;;;a.png;Chit A/null;0;0;1;0", width: 90, height: 90, gpid: "" },
      { name: "Chit B", def: "+/null/piece;;;b.png;Chit B/null;0;0;2;0", width: 90, height: 90, gpid: "" },
      { name: "Chit C", def: "+/null/piece;;;c.png;Chit C/null;0;0;3;0", width: 90, height: 90, gpid: "" },
    ],
    ...over,
  };
}

function mapWith(piles: DrawPileDef[]): MapDef {
  return { name: "Side Table", buttonName: "Side Table", boards: [], drawPiles: piles, layerOrder: [], losScale: 0 };
}

describe("deck instantiation", () => {
  it("creates one live deck per pile with all contents and face-down flag", () => {
    const decks = instantiateDecks(mapWith([pile()]));
    expect(decks).toHaveLength(1);
    expect(decks[0].id).toBe("Side Table:Blue Chits");
    expect(decks[0].remaining).toHaveLength(3);
    expect(decks[0].faceDown).toBe(true);
  });

  it("preserves declared bottom->top order (Stack.add appends the top at the end)", () => {
    const decks = instantiateDecks(mapWith([pile({ shuffle: "Never", faceDown: "Never" })]));
    expect(decks[0].remaining.map((e) => e.slot?.name)).toEqual(["Chit A", "Chit B", "Chit C"]);
    expect(decks[0].faceDown).toBe(false);
  });
});

describe("draw / shuffle / return", () => {
  it("draws top last with shuffle=Never", () => {
    const [deck] = instantiateDecks(mapWith([pile({ shuffle: "Never" })]));
    expect(drawFromDeck(deck)?.slot?.name).toBe("Chit C");
    expect(drawFromDeck(deck)?.slot?.name).toBe("Chit B");
    expect(deck.remaining).toHaveLength(1);
    expect(drawFromDeck(deck)?.slot?.name).toBe("Chit A");
    expect(drawFromDeck(deck)).toBeNull();
  });

  it("draws random remaining cards with shuffle=Always without pre-shuffling the stack", () => {
    const [deck] = instantiateDecks(mapWith([pile({ shuffle: "Always" })]));
    const before = deck.remaining.map((e) => e.slot?.name);
    expect(before).toEqual(["Chit A", "Chit B", "Chit C"]);
    const drawn = [drawFromDeck(deck), drawFromDeck(deck), drawFromDeck(deck)].map((d) => d?.slot?.name);
    expect(drawn.sort()).toEqual(["Chit A", "Chit B", "Chit C"]);
    expect(drawFromDeck(deck)).toBeNull();
  });

  it("shuffle keeps the same contents", () => {
    const [deck] = instantiateDecks(mapWith([pile({ shuffle: "Never" })]));
    shuffleDeck(deck);
    expect(deck.remaining.map((e) => e.slot?.name).sort()).toEqual(["Chit A", "Chit B", "Chit C"]);
  });

  it("reverse inverts stack order", () => {
    const [deck] = instantiateDecks(mapWith([pile({ shuffle: "Never" })]));
    reverseDeck(deck);
    expect(deck.remaining.map((e) => e.slot?.name)).toEqual(["Chit C", "Chit B", "Chit A"]);
  });

  it("returns all discard contents to the target deck preserving live entries", () => {
    const [discard, main] = instantiateDecks(mapWith([
      pile({ name: "Discard", shuffle: "Never", faceDown: "Never", slots: [] }),
      pile({ name: "Main", shuffle: "Never", faceDown: "Always" }),
    ]));
    const p1 = buildPiece("+/null/piece;;;a.png;A");
    const p2 = buildPiece("+/null/piece;;;b.png;B");
    addPieceToDeck(discard, p1);
    addPieceToDeck(discard, p2);
    expect(transferDeckContents(discard, main)).toBe(2);
    expect(discard.remaining).toHaveLength(0);
    expect(main.remaining.slice(-2).map((e) => e.piece)).toEqual([p1, p2]);
  });

  it("ReturnToDeck pushes the live piece on top and drawing yields the same piece", () => {
    const [deck] = instantiateDecks(mapWith([pile({ shuffle: "Never", faceDown: "Never" })]));
    const drawn = drawFromDeck(deck);
    expect(drawn?.piece.name()).toBe("Chit C");
    const piece = buildPiece("+/null/piece;;;custom.png;Modified");
    addPieceToDeck(deck, piece);
    expect(deck.remaining[deck.remaining.length - 1].piece).toBe(piece);
    const again = drawFromDeck(deck);
    expect(again?.piece).toBe(piece);
    expect(again?.slot).toBeNull();
  });
});
