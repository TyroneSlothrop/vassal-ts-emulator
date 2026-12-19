import { SequenceDecoder } from "../../vmod/sequence";
import { propertySheetBackground } from "../color";
import { notifyPieceChanged } from "../events";
import type { GamePiece, KeyCommand, Trait } from "../piece";
import { keyStrokeFromChar, parseKeyStroke, type KeyStroke } from "../keystroke";
import { PropertySheetDialog } from "../../ui/PropertySheetDialog";
import {
  fieldPropertyValue,
  parsePropertySheetFields,
  parsePropertySheetValues,
  PS_COMMIT_IMMEDIATELY,
  type PropertySheetField,
} from "../propertysheet";

/**
 * `propertysheet;` — PropertySheet (VASSAL/counters/PropertySheet.java): a
 * piece-local form of named properties edited through a menu command. Its
 * type carries a `~`-delimited field definition (`<typeDigit><name>`), and
 * its state carries the fields' values in the same order. The trait exposes
 * every defined field as a piece property, so labels/expressions like
 * `$Commander$` read the sheet's state (not the raw prototype default).
 *
 * Type: propertysheet;definition;menuName;launchKeyToken;commitStyle;
 *       red;green;blue;launchKeyStroke;description
 * Field types (Java constants): 0 Text, 1 Multi-line text, 2 Label Only,
 * 3–6 Tick Marks variants, 7 Spinner. Tick values are stored as `ticks/max`;
 * the property value is the part before `/` (Java updateFieldsFromState).
 */
export class PropertySheet implements Trait {
  readonly id = "propertysheet;";
  private definition = "";
  private menuName = "";
  private launchKey: KeyStroke | null = null;
  private commitStyle = PS_COMMIT_IMMEDIATELY;
  private background: string | null = null;
  private description = "";
  private state = "";
  private properties = new Map<string, string>();
  private dialog: PropertySheetDialog | null = null;

  constructor(type: string) {
    const st = new SequenceDecoder(type.substring(this.id.length), ";");
    this.definition = st.nextTokenOr("");
    this.menuName = st.nextTokenOr("");
    const launchKeyToken = st.nextTokenOr("");
    this.commitStyle = st.nextInt(PS_COMMIT_IMMEDIATELY);
    const red = st.nextTokenOr("");
    const green = st.nextTokenOr("");
    const blue = st.nextTokenOr("");
    this.background = propertySheetBackground(red, green, blue);
    const launchKeyStrokeToken = st.nextTokenOr("");
    this.description = st.nextTokenOr("");
    // Java falls back to Ctrl+<char> (default Ctrl+P) when the type uses the
    // old single-character keystroke field instead of a NamedHotKey token.
    this.launchKey = launchKeyStrokeToken
      ? parseKeyStroke(launchKeyStrokeToken)
      : keyStrokeFromChar(launchKeyToken || "P", 128);
  }

  setState(s: string): void {
    this.state = s;
    this.updateFieldsFromState();
  }

  getState(): string {
    return this.state;
  }

  /** Mirror PropertySheet.updateFieldsFromState. */
  private updateFieldsFromState(): void {
    this.properties.clear();
    const fields: PropertySheetField[] = parsePropertySheetFields(this.definition);
    const values = parsePropertySheetValues(fields, this.state);
    fields.forEach((field, i) => {
      this.properties.set(field.name, fieldPropertyValue(field, values[i] ?? ""));
    });
  }

  getProperty(key: string): string | null {
    const value = this.properties.get(key);
    return value === undefined ? null : value;
  }

  keyCommands(piece: GamePiece): KeyCommand[] {
    return [
      {
        name: this.menuName,
        stroke: this.launchKey,
        perform: () => this.edit(piece),
      },
    ];
  }

  /**
   * Open the Java-faithful PropertySheetDialog form. The dialog owns its own
   * async commit lifecycle; on every commit the trait state updates and the
   * owning app is notified so labels/lookups repaint immediately.
   */
  private edit(piece: GamePiece): boolean {
    if (typeof document === "undefined") return false;
    if (this.dialog?.isOpen()) {
      this.dialog.focus();
      return true;
    }
    let dialog: PropertySheetDialog | null = null;
    dialog = new PropertySheetDialog({
      title: piece.name() || this.description || this.menuName || "Property Sheet",
      definition: this.definition,
      state: this.state,
      commitStyle: this.commitStyle,
      background: this.background,
      onCommit: (next) => {
        this.setState(next);
        notifyPieceChanged(piece);
      },
      onClosed: () => {
        if (this.dialog === dialog) this.dialog = null;
      },
    });
    this.dialog = dialog;
    dialog.open();
    return true;
  }
}
