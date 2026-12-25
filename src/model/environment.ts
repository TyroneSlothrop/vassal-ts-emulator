import type { GamePiece } from "./piece";

/**
 * Runtime hooks the board app supplies to pure trait logic (ReportState).
 * Java reaches these through static singletons (GameModule/Map/GlobalOptions);
 * keeping them behind a small interface lets unit tests run without a DOM.
 */
export interface PieceEnvironment {
  /** GlobalOptions.autoReportEnabled(). */
  autoReportEnabled(): boolean;
  /** Map.getConfigureName() / getLocalizedConfigureName() of the piece's map. */
  mapName(piece: GamePiece): string | null;
  /** Map.locationName/getLocalizedLocationName at the piece's position. */
  locationName(piece: GamePiece): string | null;
  /** Map.getChangeFormat(noSuppress) for the piece's map. */
  changeFormat(piece: GamePiece, noSuppress: boolean): string;
  /** Map.isChangeReportingEnabled() — changed by Global Key Commands (suppress reports). */
  changeReportingEnabled(): boolean;
  /** Player id used by Mask (PieceAccess PlayerAccess); local hotseat fallback. */
  currentPlayerId?(): string;
}

const fallback: PieceEnvironment = {
  autoReportEnabled: () => true,
  mapName: (piece) => piece.mapId || null,
  locationName: () => null,
  changeFormat: () => "$message$",
  changeReportingEnabled: () => true,
  currentPlayerId: () => "local",
};

let current: PieceEnvironment = fallback;

export function setPieceEnvironment(env: Partial<PieceEnvironment> | null): void {
  current = env ? { ...fallback, ...env } : fallback;
}

export function getPieceEnvironment(): PieceEnvironment {
  return current;
}
