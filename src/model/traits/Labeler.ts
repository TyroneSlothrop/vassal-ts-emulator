import { SequenceDecoder } from "../../vmod/sequence";
import { evaluateLocalizedFormattedText } from "../../vmod/expression";
import type { GamePiece, KeyCommand, LabelPlacement, LabelStyle, Trait } from "../piece";
import { parseKeyStroke, type KeyStroke } from "../keystroke";
import { parseVassalColor } from "../color";

/** Block-level tags become line breaks, other tags drop, entities decode. */
export function htmlLabelToText(html: string): string {
  return html
    .replace(/<(?:style|script)[^>]*>[\s\S]*?<\/(?:style|script)>/gi, "")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6])[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/gi, "&")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * `label;...` — a text label attached to the piece. The full type has many
 * styling fields; we parse the menu command + keystroke and render the
 * label text (which lives in the state). Editing prompts the user.
 */
export class Labeler implements Trait {
  readonly id = "label;";
  private menuCommand = "Change Label";
  private key: KeyStroke | null = null;
  private label = "";
  private placement: LabelPlacement | null = null;
  private propertyName = "TextLabel";
  // Java Labeler styling fields (myGetType order: fontSize, textBg, textFg).
  private fontSize = 10;
  /** textBg: null = no background (Java nextColor(null) — transparent). */
  private textBg: string | null = null;
  /** textFg: Java default Color.black. */
  private textFg = "#000000";
  private fontFamily = "Dialog";
  private fontStyle = 0; // java.awt.Font.PLAIN
  private rotateDegrees = 0;
  /** nameFormat (Java Labeler nameFormat): `$pieceName$ ($label$)` default. */
  private nameFormat = "$pieceName$ ($label$)";
  /** alwaysUseFormat: evaluate nameFormat even while the label state is blank. */
  private alwaysUseFormat = false;

  constructor(type: string) {
    const st = new SequenceDecoder(type.substring(this.id.length), ";");
    this.key = parseKeyStroke(st.nextTokenOr("")); // labelKey
    this.menuCommand = st.nextTokenOr("Change Label");
    this.fontSize = st.nextInt(10);
    this.textBg = parseVassalColor(st.nextTokenOr(""));
    this.textFg = parseVassalColor(st.nextTokenOr("")) ?? "#000000";
    // Anchor fields (Java Labeler.getLabelPosition); defaults mirror Java.
    this.placement = {
      vPos: st.nextTokenOr("t"),
      vOff: st.nextInt(0),
      hPos: st.nextTokenOr("c"),
      hOff: st.nextInt(0),
      vJust: st.nextTokenOr("b"),
      hJust: st.nextTokenOr("c"),
    };
    // Java Labeler.clean: `$PieceName$` would recurse; rewrite to lowercase.
    this.nameFormat = st.nextTokenOr("$pieceName$ ($label$)").replace(/\$PieceName\$/g, "$pieceName$");
    this.fontFamily = st.nextTokenOr("Dialog");
    this.fontStyle = st.nextInt(0);
    this.rotateDegrees = st.nextInt(0);
    this.propertyName = st.nextTokenOr("TextLabel");
    st.nextTokenOr(""); // description
    this.alwaysUseFormat = st.nextBoolean(false);
  }

  labelPlacement(): LabelPlacement | null {
    return this.placement;
  }

  labelStyle(): LabelStyle {
    return {
      fontFamily: this.fontFamily,
      fontSize: this.fontSize,
      fontStyle: this.fontStyle,
      textBg: this.textBg ?? undefined,
      textFg: this.textFg,
      rotateDegrees: this.rotateDegrees,
    };
  }

  setState(s: string): void {
    this.label = s;
  }
  getState(): string {
    return this.label;
  }

  labelText(): string | null {
    if (!this.label) return null;
    // Swing renders JLabel text starting with "<html>" as HTML (modules build
    // whole scenario cards this way). The renderer rasterizes htmlLabel();
    // this text form is the fallback when rasterization is unavailable.
    return /^\s*<html/i.test(this.label) ? htmlLabelToText(this.label) : this.label;
  }

  /** Raw markup when the label is Swing-HTML (rendered as real HTML). */
  htmlLabel(): string | null {
    return /^\s*<html/i.test(this.label) ? this.label : null;
  }

  getProperty(key: string): string | null {
    // Raw (unsubstituted) label, so a $label$ ref can't recurse.
    if (key === "LabelText" || key === "label" || key === this.propertyName) return this.label;
    return null;
  }

  /**
   * Java Labeler.getLocalizedLabel(): the label state is itself a
   * FormattedString evaluated against the outermost piece; `$pieceName$` is
   * pre-bound to the inner piece name to stop recursion.
   */
  private localizedLabel(piece: GamePiece): string {
    if (!this.label) return "";
    let raw = this.label;
    const selfRef = `$${this.propertyName}$`;
    if (this.propertyName) {
      while (raw.includes(selfRef)) raw = raw.replace(selfRef, "");
    }
    const innerName = piece.name(); // Java setLabel pre-binds pieceName to inner name
    return evaluateLocalizedFormattedText(raw, (key) => key === "pieceName" ? innerName : piece.getProperty(key));
  }

  /** Java Labeler.getLocalizedName: nameFormat with pieceName=$inner$ and label=$label$. */
  localizedName(piece: GamePiece, inner: string): string {
    if (this.label.length === 0 && !this.alwaysUseFormat) return inner;
    const props: Record<string, string> = {
      pieceName: inner,
      label: this.localizedLabel(piece),
    };
    return evaluateLocalizedFormattedText(this.nameFormat, (key) => {
      if (Object.prototype.hasOwnProperty.call(props, key)) return props[key];
      return piece.getProperty(key);
    });
  }

  keyCommands(_piece: GamePiece): KeyCommand[] {
    return [
      {
        // Verbatim menu text: Java's Labeler shows no menu entry when the
        // module left menuCommand empty (the label key still works).
        name: this.menuCommand,
        stroke: this.key,
        perform: () => {
          const next = typeof window !== "undefined" ? window.prompt("Label:", this.label) : null;
          if (next == null) return false;
          this.label = next;
          return true;
        },
      },
    ];
  }
}
