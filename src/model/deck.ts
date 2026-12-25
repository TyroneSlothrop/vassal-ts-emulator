/**
 * Live DrawPile ("Deck") state — a port of the stock VASSAL Deck/Stack order
 * and draw rules needed by the card/room stacks.
 *
 * Ordering mirrors Java Stack: `remaining` is bottom→top (last element is the
 * top card). A DrawPile's children are added in XML order, so the last
 * CardSlot is the initial top card. When shuffle="Always", each draw picks a
 * random remaining card (Deck.drawCards); otherwise the top card is drawn.
 * Entries keep their original PieceSlot until materialized, then retain the
 * live GamePiece so ReturnToDeck/draw cycles preserve rotated/flipped state.
 */
import type { DrawPileDef, MapDef, PieceSlotDef } from "../vmod/buildfile";
import { buildPiece } from "../vmod/piece-type";
import type { GamePiece } from "./piece";

export interface DeckEntry {
  /** Original palette slot, or null for a piece returned by ReturnToDeck. */
  slot: PieceSlotDef | null;
  /** Materialized live piece; preserves state across return/draw. */
  piece?: GamePiece;
}

export interface DeckState {
  /** Stable id: `<mapName>:<pile name>`. */
  id: string;
  def: DrawPileDef;
  /** Contents in Stack order: index 0 = bottom, last = top. */
  remaining: DeckEntry[];
  faceDown: boolean;
  /** Cached materialized top piece for rendering (never owned by a map). */
  topPiece: GamePiece | null;
}

/** Java Deck.setFaceDownOption: Never/MenuDefaultUp start face up. */
export function initialFaceDown(def: DrawPileDef): boolean {
  return !(def.faceDown === "Never" || def.faceDown === "MenuDefaultUp");
}

/** Build the live decks a map's DrawPiles declare (new-game setup). */
export function instantiateDecks(map: MapDef): DeckState[] {
  return map.drawPiles.map((def) => ({
    id: `${def.mapName}:${def.name}`,
    def,
    remaining: [...def.slots].map((slot) => ({ slot })),
    faceDown: initialFaceDown(def),
    topPiece: null,
  }));
}

/** Materialize (once) the GamePiece for a deck entry. */
export function entryPiece(entry: DeckEntry): GamePiece {
  if (entry.piece) return entry.piece;
  if (!entry.slot) throw new Error("Deck entry has neither piece nor slot");
  entry.piece = buildPiece(entry.slot.def);
  return entry.piece;
}

/** Top card entry without removing it. */
export function topEntry(deck: DeckState): DeckEntry | null {
  return deck.remaining.length ? deck.remaining[deck.remaining.length - 1] : null;
}

/** Cached materialized top piece for deck rendering. */
export function deckTopPiece(deck: DeckState): GamePiece | null {
  const top = topEntry(deck);
  if (!top) {
    deck.topPiece = null;
    return null;
  }
  if (deck.topPiece && deck.topPiece !== top.piece) deck.topPiece = null;
  if (!deck.topPiece) {
    try {
      deck.topPiece = entryPiece(top);
    } catch (err) {
      console.error("deck top piece failed:", deck.def.name, err);
      deck.topPiece = null;
    }
  }
  return deck.topPiece;
}

/**
 * Pop a card from the deck per Java Deck.drawCards: shuffle="Always" draws a
 * random remaining card; otherwise the top (last stack element) is drawn.
 * Deck.pieceRemoved marks the drawn piece ObscuredToOthers when the deck is
 * face down and drawFaceUp is false.
 */
export function drawFromDeck(deck: DeckState): { slot: PieceSlotDef | null; piece: GamePiece } | null {
  if (!deck.remaining.length) return null;
  const idx = deck.def.shuffle === "Always"
    ? Math.floor(Math.random() * deck.remaining.length)
    : deck.remaining.length - 1;
  const [entry] = deck.remaining.splice(idx, 1);
  const piece = entryPiece(entry);
  piece.setObscuredToOthers(deck.faceDown && !deck.def.drawFaceUp);
  deck.topPiece = null;
  return { slot: entry.slot, piece };
}

/** Place an existing piece on top of the deck (ReturnToDeck). */
export function addPieceToDeck(deck: DeckState, piece: GamePiece): void {
  deck.remaining.push({ slot: null, piece });
  deck.topPiece = null;
}

/** Java Deck.shuffle: randomize remaining stack order. */
export function shuffleDeck(deck: DeckState): void {
  const arr = deck.remaining;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  deck.topPiece = null;
}

/** Deck.reverse: reverse stack order. */
export function reverseDeck(deck: DeckState): void {
  deck.remaining.reverse();
  deck.topPiece = null;
}

/** Deck.doFaceFlip: toggle face-down state (top rendering only; pieces keep their state). */
export function flipDeck(deck: DeckState): void {
  deck.faceDown = !deck.faceDown;
}

/**
 * Deck.sendToDeck: move every card from source into the target DrawPile.
 * Order is preserved bottom→top; use shuffleDeck(target) to randomize redraws.
 */
export function transferDeckContents(source: DeckState, target: DeckState): number {
  if (source === target) return 0;
  const entries = source.remaining.splice(0);
  target.remaining.push(...entries);
  source.topPiece = null;
  target.topPiece = null;
  return entries.length;
}

export function setDeckFaceDown(deck: DeckState, down: boolean): void {
  deck.faceDown = down;
  deck.topPiece = null;
}
