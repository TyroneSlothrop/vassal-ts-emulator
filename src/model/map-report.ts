import type { MapDef } from "../vmod/buildfile";
import { evaluateLocalizedFormattedText } from "../vmod/expression";
import type { GamePiece } from "./piece";
import { getGlobalProperty } from "./globals";

/**
 * Port of the Map auto-report formats (VASSAL/build/module/Map.java +
 * map/MovementReporter.java). Chat lines always go through FormattedString
 * with the map's reported properties and the chatter adds a leading "* ".
 */
export interface ResolvedMapFormats {
  createFormat: string;
  moveToFormat: string;
  moveWithinFormat: string;
  changeFormat: string;
  onlyReportChangedLocation: boolean;
}

// Editor.Map.report_*_default (Editor.properties). Java converts &rarr; to →.
const DEFAULT_CREATE = "$pieceName$ created in $location$ *";
const DEFAULT_MOVE = "$pieceName$ moves $previousLocation$ → $location$ *";

/** Resolve explicit Map report formats or Java's board-dependent defaults. */
export function resolveMapFormats(map: MapDef): ResolvedMapFormats {
  const board = map.boards[0];
  // Java Map.getCreateFormat/getMoveToFormat/getMoveWithinFormat inspect only
  // the first board, and only when the board picker has boards.
  const hasBoard = !!board;
  const hasGrid = !!board?.grid;
  const hasNumbering = !!board?.grid?.numbering;

  let createFormat = map.createFormat;
  if (createFormat === undefined) {
    createFormat = hasBoard && (!hasGrid || !hasNumbering) ? "" : DEFAULT_CREATE;
  }

  let moveToFormat = map.moveToFormat;
  if (moveToFormat === undefined) {
    moveToFormat = hasBoard && (!hasGrid || hasNumbering) ? "" : DEFAULT_MOVE;
  }

  let moveWithinFormat = map.moveWithinFormat;
  if (moveWithinFormat === undefined) {
    moveWithinFormat = hasBoard && !hasGrid ? "" : DEFAULT_MOVE;
  }
  // Map.setAttribute("suppressAuto", true) blanks moveWithinFormat (legacy
  // suppress-auto-report checkbox); explicit moveWithinFormat still applies
  // only when suppressAuto is false/absent.
  if (map.suppressAuto) moveWithinFormat = "";

  const changeFormat = map.changeFormat !== undefined ? map.changeFormat : "$message$";
  return {
    createFormat,
    moveToFormat,
    moveWithinFormat,
    changeFormat,
    onlyReportChangedLocation: map.onlyReportChangedLocation ?? false,
  };
}

/** MovementReporter.shouldReport: not invisible to me or to others. */
export function shouldAutoReportPiece(piece: GamePiece): boolean {
  return piece.getProperty("InvisibleToMe") !== "true"
    && piece.getProperty("InvisibleToOthers") !== "true";
}

/** Evaluate a Map format with the passed properties overriding map/global props. */
function evalMapFormat(format: string, props: Record<string, string>): string {
  const lookup = (name: string): string | null => {
    if (Object.prototype.hasOwnProperty.call(props, name)) return props[name];
    return getGlobalProperty(name);
  };
  return evaluateLocalizedFormattedText(format, lookup);
}

/** MovementReporter.createFormat branch for a newly added piece. */
export function mapCreateReport(
  piece: GamePiece,
  map: MapDef,
  location: string | null,
  autoReport = true,
): string | null {
  if (!autoReport || !shouldAutoReportPiece(piece)) return null;
  const formats = resolveMapFormats(map);
  if (formats.createFormat.length === 0) return null;
  const text = evalMapFormat(formats.createFormat, {
    pieceName: piece.localizedName(),
    location: location ?? "",
    mapName: map.name,
  });
  return text.length > 0 ? `* ${text}` : null;
}

export interface MoveReportOptions {
  /** Source map when moving across windows; omitted/equal = within this map. */
  fromMap?: MapDef | null;
  fromLocation: string | null;
  toLocation: string | null;
  autoReport?: boolean;
}

/** MovementReporter moveWithinFormat / moveToFormat branch. */
export function mapMoveReport(
  piece: GamePiece,
  map: MapDef,
  opts: MoveReportOptions,
): string | null {
  const autoReport = opts.autoReport ?? true;
  if (!autoReport || !shouldAutoReportPiece(piece)) return null;
  const formats = resolveMapFormats(map);
  const fromMap = opts.fromMap ?? map;
  const sameMap = fromMap === map;
  const fromLoc = opts.fromLocation ?? "";
  const toLoc = opts.toLocation ?? "";
  if (sameMap && formats.onlyReportChangedLocation && fromLoc === toLoc) return null;
  const format = sameMap ? formats.moveWithinFormat : formats.moveToFormat;
  if (format.length === 0) return null;
  const text = evalMapFormat(format, {
    pieceName: piece.localizedName(),
    location: toLoc,
    previousLocation: fromLoc,
    mapName: map.name,
    previousMap: fromMap.name,
  });
  return text.length > 0 ? `* ${text}` : null;
}
