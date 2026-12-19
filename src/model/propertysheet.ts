import { SequenceDecoder, SequenceEncoder } from "../vmod/sequence";
import { leadingInt, trailingInt } from "./color";

/**
 * Pure PropertySheet codec helpers (VASSAL/counters/PropertySheet.java).
 * Field types match the Java constants:
 *   0 Text, 1 Multi-line text, 2 Label Only, 3 Tick Marks,
 *   4 Tick Marks with Max, 5 Tick Marks with Value, 6 Tick Marks with Value &
 *   Max, 7 Spinner.
 */
export const PS_TEXT_FIELD = 0;
export const PS_TEXT_AREA = 1;
export const PS_LABEL_ONLY = 2;
export const PS_TICKS = 3;
export const PS_TICKS_MAX = 4;
export const PS_TICKS_VAL = 5;
export const PS_TICKS_VALMAX = 6;
export const PS_SPINNER = 7;

export const PS_COMMIT_IMMEDIATELY = 0;
export const PS_COMMIT_ON_APPLY = 1;
export const PS_COMMIT_ON_CLOSE = 2;

/** Java writes this placeholder in the state slot of Label Only rows. */
export const PS_LABEL_ONLY_STATE = "Unknown";

export interface PropertySheetField {
  /** Numeric field type (0–7). */
  type: number;
  name: string;
}

export interface TickPanelState {
  ticks: number;
  max: number;
  /** TICKS_VAL / TICKS_VALMAX expose the numeric current value field. */
  showValue: boolean;
  /** TICKS_MAX / TICKS_VALMAX expose the numeric max field. */
  showMax: boolean;
}

/** Decode `<typeDigit><name>~...` into ordered fields. */
export function parsePropertySheetFields(definition: string): PropertySheetField[] {
  const dec = new SequenceDecoder(definition, "~");
  const out: PropertySheetField[] = [];
  while (dec.hasMoreTokens()) {
    const code = dec.nextToken();
    if (code.length === 0) continue;
    out.push({ type: code.charCodeAt(0) - 48, name: code.substring(1) });
  }
  return out;
}

/** Raw state tokens aligned with the definition fields (missing -> ""). */
export function parsePropertySheetValues(fields: PropertySheetField[], state: string): string[] {
  const dec = new SequenceDecoder(state, "~");
  return fields.map(() => (dec.hasMoreTokens() ? dec.nextToken() : ""));
}

/** Encode raw field values back into a `~`-delimited VASSAL state string. */
export function encodePropertySheetState(values: string[]): string {
  const enc = new SequenceEncoder("~");
  for (const v of values) enc.append(v);
  return enc.getValue();
}

/** Value exposed as a piece property (ticks drop `/max`). */
export function fieldPropertyValue(field: PropertySheetField, raw: string): string {
  if (field.type >= PS_TICKS && field.type <= PS_TICKS_VALMAX) {
    const index = raw.indexOf("/");
    if (index > 0) return raw.substring(0, index);
  }
  return raw;
}

/** Parse a TickPanel state token using Java atoi / atoiRight semantics. */
export function parseTickValue(value: string): { ticks: number; max: number } {
  const num = leadingInt(value);
  let max = trailingInt(value);
  if (max === 0 && num > 0) max = num;
  const ticks = Math.max(0, Math.min(max, num));
  return { ticks, max };
}

/** Parse a tick field token and expose which numeric boxes it shows. */
export function parseTickPanel(type: number, raw: string): TickPanelState {
  const { ticks, max } = parseTickValue(raw);
  return {
    ticks,
    max,
    showValue: type === PS_TICKS_VAL || type === PS_TICKS_VALMAX,
    showMax: type === PS_TICKS_MAX || type === PS_TICKS_VALMAX,
  };
}

export function formatTickValue(ticks: number, max: number): string {
  return `${ticks}/${max}`;
}

/** True when a field uses the TickPanel widget. */
export function isTickField(type: number): boolean {
  return type >= PS_TICKS && type <= PS_TICKS_VALMAX;
}

/**
 * TickLabel mouseClicked semantics (VASSAL PropertySheet.TickLabel): clicking
 * box `index` (1-based) selects it unless it is already the last selected
 * tick, in which case it clears it.
 */
export function toggleTickValue(ticks: number, max: number, index: number): number {
  if (max <= 0) return 0;
  const n = Math.max(1, Math.min(max, index));
  return n === ticks ? n - 1 : n;
}
