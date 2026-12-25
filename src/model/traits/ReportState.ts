import { SequenceDecoder } from "../../vmod/sequence";
import { evaluateLocalizedFormattedText } from "../../vmod/expression";
import { strokesEqual } from "../keystroke";
import { getPieceEnvironment } from "../environment";
import type { GamePiece, KeyCommand, Trait } from "../piece";
import { decodeKeyList } from "./TriggerAction";

/**
 * `report;` — ReportState (VASSAL/counters/ReportState.java): posts a
 * formatted chat message whenever the piece receives one of its trigger
 * keystrokes. Type: report;keys;reportFormat;cycleKeys;cycleFormats;
 * description;noSuppress.
 *
 * Java runs inner traits first (`keyEvent` calls `piece.keyEvent(stroke)`
 * before `myKeyEvent`), so the format sees post-command state. We queue the
 * evaluation on the piece's dispatch stack and run it after the inner chain.
 */
export class ReportState implements Trait {
  readonly id = "report;";
  private keys = decodeKeyList("");
  private reportFormat = "";
  private cycleKeys = decodeKeyList("");
  private cycleFormats: string[] = [];
  private noSuppress = false;
  private cycleIndex = -1;

  constructor(type: string) {
    const st = new SequenceDecoder(type.substring(this.id.length), ";");
    this.keys = decodeKeyList(st.nextTokenOr(""));
    this.reportFormat = st.nextTokenOr("$location$: $newPieceName$ *");
    this.cycleKeys = decodeKeyList(st.nextTokenOr(""));
    const formats = new SequenceDecoder(st.nextTokenOr(""), ",");
    while (formats.hasMoreTokens()) {
      const f = formats.nextToken();
      if (f) this.cycleFormats.push(f);
    }
    st.nextTokenOr(""); // description
    this.noSuppress = st.nextBoolean(false);
  }

  setState(s: string): void {
    if (!s) {
      this.cycleIndex = -1;
      return;
    }
    const n = Number.parseInt(s, 10);
    this.cycleIndex = Number.isFinite(n) ? n : -1;
  }

  getState(): string {
    return String(this.cycleIndex);
  }

  keyCommands(piece: GamePiece): KeyCommand[] {
    const out: KeyCommand[] = [];
    for (const k of this.keys) {
      if (!k) continue;
      out.push({ name: "", stroke: k, perform: () => this.schedule(piece, k, false) });
    }
    for (const k of this.cycleKeys) {
      if (!k) continue;
      out.push({ name: "", stroke: k, perform: () => this.schedule(piece, k, true) });
    }
    return out;
  }

  private schedule(piece: GamePiece, stroke: NonNullable<KeyCommand["stroke"]>, cycleKey: boolean): boolean {
    piece.deferAfterDispatch(() => {
      this.myKeyEvent(piece, stroke, cycleKey);
      return false;
    });
    return false;
  }

  /** Java ReportState.myKeyEvent. */
  private myKeyEvent(
    piece: GamePiece,
    stroke: NonNullable<KeyCommand["stroke"]>,
    cycleKey: boolean,
  ): void {
    const env = getPieceEnvironment();
    const outer = piece;
    const mapName = env.mapName(piece);
    const location = env.locationName(piece);

    // Retrieve the inner-trait state before this command (Properties.SNAPSHOT).
    const oldUnitName = piece.dispatchSnapshotLocalizedName();
    const oldInvisible = piece.dispatchSnapshotInvisibleToOthers();
    const wasVisible = oldUnitName !== null && oldInvisible !== "true";
    const isVisible = piece.getProperty("InvisibleToOthers") !== "true";
    if (!(isVisible || wasVisible)) return;

    // Find the Command Name from the outermost key commands (Java loop).
    let commandName = "";
    for (const keyCommand of piece.keyCommands()) {
      if (keyCommand.name && strokesEqual(stroke, keyCommand.stroke)) commandName = keyCommand.name;
    }

    const props: Record<string, string> = {
      mapName: mapName ?? "",
      location: location ?? "",
      oldMapName: piece.getProperty("OldMap") ?? "",
      oldLocation: piece.getProperty("OldLocationName") ?? "",
      oldPieceName: oldUnitName ?? "",
      newPieceName: outer.localizedName(),
      menuCommand: commandName,
    };

    // Cycle format selection + index advance (Java only advances when the
    // format is executed, i.e. after the visibility gate).
    let theFormat = this.reportFormat;
    if (this.cycleIndex >= 0 && this.cycleFormats.length > 0) {
      if (!cycleKey) {
        theFormat = this.cycleFormats[this.cycleIndex % this.cycleFormats.length];
        this.cycleIndex = (this.cycleIndex + 1) % this.cycleFormats.length;
      } else {
        this.cycleIndex = (this.cycleIndex + this.cycleFormats.length - 1) % this.cycleFormats.length;
        theFormat = this.cycleFormats[this.cycleIndex];
      }
    }

    // OldAndNewPieceProperties: names starting with "old" read the snapshot;
    // everything else reads the current outer piece. Format properties win.
    const lookup = (name: string): string | null => {
      if (Object.prototype.hasOwnProperty.call(props, name)) return props[name];
      if (name.startsWith("old") && name.length >= 4) {
        const stripped = name.substring(3);
        if (stripped === "localizedName" || stripped === "PieceName" || stripped === "pieceName") {
          return oldUnitName;
        }
        return null;
      }
      return outer.getProperty(name);
    };

    let reportText = evaluateLocalizedFormattedText(theFormat, lookup);

    // Map.getChangeFormat(noSuppress) wraps the report text through `$message$`.
    if (mapName !== null) {
      props.message = reportText;
      reportText = evaluateLocalizedFormattedText(env.changeFormat(piece, this.noSuppress), lookup);
    } else if (!env.changeReportingEnabled() && !this.noSuppress) {
      reportText = "";
    } else {
      props.message = reportText;
      reportText = evaluateLocalizedFormattedText("$message$", lookup);
    }

    if (reportText.length > 0) {
      piece.pendingReports.push(`* ${reportText}`);
    }
  }
}
