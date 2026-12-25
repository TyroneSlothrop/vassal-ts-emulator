import type { GamePiece } from "./piece";

type PieceChangeListener = (piece: GamePiece) => void;

let listener: PieceChangeListener | null = null;

/** Register the app redraw hook for trait edits that commit asynchronously. */
export function setPieceChangedHandler(fn: PieceChangeListener | null): void {
  listener = fn;
}

/** Signal that a piece's state changed outside the synchronous command path. */
export function notifyPieceChanged(piece: GamePiece): void {
  listener?.(piece);
}
