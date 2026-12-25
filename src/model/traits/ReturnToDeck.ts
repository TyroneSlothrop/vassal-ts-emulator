import { SequenceDecoder } from "../../vmod/sequence";
import { evaluateFormattedText } from "../../vmod/expression";
import { parseKeyStroke, type KeyStroke } from "../keystroke";
import type { GamePiece, KeyCommand, Trait } from "../piece";

/**
 * `return;` — Return to Deck (VASSAL/counters/ReturnToDeck.java).
 *
 * Type: return;commandName;key;deckName;selectDeckPrompt;description;version;
 *       deckSelect;deckExpression
 * Version >= 2 stores deckSelect + deckExpression separately (the legacy
 * deckName field is kept for round-tripping). A fixed deck (the common case)
 * names the destination DrawPile to move the piece into; deckSelect prompts
 * for a deck at command time.
 */
export class ReturnToDeck implements Trait {
  readonly id = "return;";
  private returnCommand = "Return to Deck";
  private returnKey: KeyStroke | null = null;
  private deckId = "";
  private selectDeckPrompt = "Select destination";
  private deckSelect = false;
  private deckExpression = "";

  constructor(type: string) {
    const st = new SequenceDecoder(type.substring(this.id.length), ";");
    this.returnCommand = st.nextTokenOr("Return to Deck");
    this.returnKey = parseKeyStroke(st.nextTokenOr(""));
    this.deckId = st.nextTokenOr("");
    this.selectDeckPrompt = st.nextTokenOr("Select destination");
    st.nextTokenOr(""); // description
    const version = st.nextInt(0);
    if (version < 2) {
      this.deckSelect = !this.deckId;
      this.deckExpression = this.deckId;
    } else {
      this.deckSelect = st.nextBoolean(false);
      this.deckExpression = st.nextTokenOr("");
    }
  }

  setState(_s: string): void {}
  getState(): string {
    return "";
  }

  keyCommands(piece: GamePiece): KeyCommand[] {
    if (!this.returnCommand || !this.returnKey) return [];
    return [
      {
        name: this.returnCommand,
        stroke: this.returnKey,
        perform: () => {
          const deckName = this.deckSelect
            ? ""
            : evaluateFormattedText(this.deckExpression, (key) => piece.getProperty(key));
          piece.pendingReturn = {
            deckSelect: this.deckSelect,
            deckName,
            prompt: this.selectDeckPrompt,
          };
          return false;
        },
      },
    ];
  }
}
