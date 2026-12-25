import { SequenceDecoder } from "../../vmod/sequence";
import { parseKeyStroke, type KeyStroke } from "../keystroke";
import { getPieceEnvironment } from "../environment";
import type { GamePiece, KeyCommand, MaskedView, Trait } from "../piece";

/**
 * `obs;` — Obscurable / Mask (VASSAL/counters/Obscurable.java).
 *
 * This trait supplies the card/room back-side behavior and its Flip/Mask/
 * Reveal command. Type fields:
 *   obs;hideKey;imageName;hideCommand[;displayStyle[styleImage]][;maskName
 *      [;access][;peekCommand][;description][;autoPeekRollover][;dealKey
 *      [;dealExpression]]]
 *
 * State: `obscuredBy;options` (`null` = unmasked). `obscuredBy` equal to the
 * current player id is "obscured to others" (the active player can unmask);
 * `nobody` is obscured to everyone (deck face-down rendering).
 */
export class Obscurable implements Trait {
  readonly id = "obs;";
  private hideKey: KeyStroke | null = null;
  private imageName = "";
  private hideCommand = "Mask";
  /** 'I' inset, 'B' background, 'G' use image, 'P' peek, '2' image inset. */
  private displayStyle = "I";
  private obscuredToOthersImage = "";
  private maskName = "?";
  private peekCommand = "Peek";
  private peekKey: KeyStroke | null = null;
  private autoPeekRollover = false;
  private dealKey: KeyStroke | null = null;
  /** null = unmasked; otherwise player id or "nobody". */
  private obscuredBy: string | null = null;
  private obscuredOptions = "";

  constructor(type: string) {
    const st = new SequenceDecoder(type.substring(this.id.length), ";");
    this.hideKey = parseKeyStroke(st.nextTokenOr(""));
    this.imageName = st.nextTokenOr("");
    this.hideCommand = st.nextTokenOr("Mask");
    let hasStyle = false;
    if (st.hasMoreTokens()) {
      const style = st.nextTokenOr("I");
      this.displayStyle = (style.charAt(0) || "I").toUpperCase();
      hasStyle = true;
      if (this.displayStyle === "G" && style.length > 1) {
        this.obscuredToOthersImage = style.substring(1);
      } else if (this.displayStyle === "P") {
        // P style optionally carries a peek key: P<char> or P<encoded named key>
        const keyPart = style.substring(1);
        if (keyPart.length === 1) {
          this.peekKey = parseKeyStroke(`${keyPart.charCodeAt(0)},128`);
          this.autoPeekRollover = false;
        } else if (keyPart.length > 1) {
          this.peekKey = parseKeyStroke(keyPart);
          this.autoPeekRollover = false;
        } else {
          this.autoPeekRollover = true;
        }
      }
    }
    this.maskName = st.nextTokenOr("?");
    st.nextTokenOr(""); // PieceAccess (player:/side:/sides:); local hotseat access is player-local
    this.peekCommand = st.nextTokenOr("Peek");
    st.nextTokenOr(""); // description
    this.autoPeekRollover = st.nextBoolean(hasStyle ? false : this.autoPeekRollover);
    this.dealKey = parseKeyStroke(st.nextTokenOr(""));
    st.nextTokenOr(""); // dealExpression (side dealing unsupported in local hotseat)
  }

  setState(s: string): void {
    const st = new SequenceDecoder(s, ";");
    const by = st.nextTokenOr("null");
    this.obscuredBy = by === "" || by === "null" ? null : by;
    this.obscuredOptions = st.nextTokenOr("");
  }

  getState(): string {
    return `${this.obscuredBy ?? "null"};${this.obscuredOptions}`;
  }

  private currentPlayerId(): string {
    return getPieceEnvironment().currentPlayerId?.() ?? "local";
  }

  private hasAccess(obscuredBy: string): boolean {
    if (obscuredBy === "nobody") return false;
    return obscuredBy === this.currentPlayerId();
  }

  /** Java Obscurable.obscuredToMe. */
  obscuredToMe(): boolean {
    return this.obscuredBy != null && !this.hasAccess(this.obscuredBy);
  }

  /** Java Obscurable.obscuredToOthers. */
  obscuredToOthers(): boolean {
    return this.obscuredBy != null;
  }

  isMaskable(): boolean {
    return this.obscuredBy == null || this.hasAccess(this.obscuredBy);
  }

  setObscuredToOthers(_piece: GamePiece, hidden: boolean): void {
    // Java Obscurable.setProperty("ObscuredToOthers", Boolean):
    // true sets obscuredBy to the current player id, false clears it.
    if (hidden) {
      this.obscuredBy = this.currentPlayerId();
      this.obscuredOptions = "";
    } else {
      this.obscuredBy = null;
      this.obscuredOptions = "";
    }
  }

  private resetOrMask(): void {
    // Java myKeyEvent hide action: if obscured to others or to me -> clear;
    // if visible to me and unmasked -> set current player id.
    if (this.obscuredToOthers() || this.obscuredToMe()) {
      this.obscuredBy = null;
      this.obscuredOptions = "";
    } else if (!this.obscuredToMe()) {
      this.obscuredBy = this.currentPlayerId();
      this.obscuredOptions = "";
    }
  }

  maskedView(_piece: GamePiece, forceObscuredBy?: string | null): MaskedView | null {
    const by = forceObscuredBy !== undefined ? forceObscuredBy : this.obscuredBy;
    if (by == null) return null;
    const toMe = by === "nobody" || !this.hasAccess(by);
    if (toMe) {
      return this.imageName ? { image: this.imageName, overlay: false } : null;
    }
    if (this.displayStyle === "G") {
      const image = this.obscuredToOthersImage || this.imageName;
      return image ? { image, overlay: true } : null;
    }
    if (this.displayStyle === "P") {
      // Masked piece showed a back view; while selected the owner peeks at it.
      return this.imageName ? { image: this.imageName, overlay: false } : null;
    }
    return this.imageName ? { image: this.imageName, overlay: false } : null;
  }

  getProperty(key: string): string | null {
    if (key === "ObscuredToOthers") return String(this.obscuredToOthers());
    if (key === "Obscured") return String(this.obscuredToMe());
    if (key === "obs;") return this.obscuredBy;
    return null;
  }

  localizedName(_piece: GamePiece, inner: string): string {
    if (this.obscuredBy == null) return inner;
    const mask = this.maskName || "?";
    if (this.obscuredToMe()) return mask;
    return this.obscuredToOthers() ? `${inner}(${mask})` : inner;
  }

  keyCommands(_piece: GamePiece): KeyCommand[] {
    const out: KeyCommand[] = [];
    if (this.hideCommand.length > 0 && this.isMaskable()) {
      out.push({
        name: this.hideCommand,
        stroke: this.hideKey,
        perform: () => {
          this.resetOrMask();
          return true;
        },
      });
    }
    if (this.displayStyle === "P" && this.peekCommand.length > 0 && this.peekKey) {
      out.push({
        name: this.peekCommand,
        stroke: this.peekKey,
        perform: () => true,
      });
    }
    if (this.dealKey) {
      // Java deal-facedown-to-side command; no side roster in local hotseat.
      out.push({
        name: "",
        stroke: this.dealKey,
        perform: () => {
          this.obscuredBy = this.currentPlayerId();
          return true;
        },
      });
    }
    return out;
  }
}
