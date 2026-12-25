/**
 * VASSAL ColorConfigurer encoding (ColorConfigurer.colorToString /
 * stringToColor): `r,g,b` or `r,g,b,a` (0–255 components), legacy `0xRRGGBB`
 * (or `#RRGGBB`), empty or `"null"` meaning no color (null), invalid values
 * default to black.
 */

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.trunc(n)));
}

function component(s: string): number | null {
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 && n <= 255 ? n : null;
}

/** Parse a Java ColorConfigurer token into a CSS color (or null). */
export function parseVassalColor(value: string | null | undefined): string | null {
  if (value == null || value.length === 0 || value === "null") return null;
  if (/^(0x|#)/i.test(value)) {
    const hexText = value.charAt(0) === "#" ? value.substring(1) : value.substring(2);
    if (!/^[0-9a-f]+$/i.test(hexText)) return "#000000";
    const hex = parseInt(hexText, 16);
    if (!Number.isFinite(hex)) return "#000000";
    const r = (hex >> 16) & 0xff;
    const g = (hex >> 8) & 0xff;
    const b = hex & 0xff;
    return `rgb(${r}, ${g}, ${b})`;
  }
  const parts = value.split(",");
  if (parts.length === 3 || parts.length === 4) {
    const nums = parts.map(component);
    if (nums.every((n) => n !== null)) {
      const [r, g, b, a] = nums as number[];
      if (a !== undefined) return `rgba(${r}, ${g}, ${b}, ${a / 255})`;
      return `rgb(${r}, ${g}, ${b})`;
    }
    return "#000000"; // Java stringToColor falls back to BLACK on bad data.
  }
  return "#000000";
}

/** Java PropertySheet's `atoi` helper: parse leading decimal digits. */
export function leadingInt(value: string | null | undefined): number {
  if (!value) return 0;
  let n = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) break;
    n = n * 10 + (c - 48);
  }
  return n;
}

/** Java PropertySheet's `atoiRight` helper: parse trailing decimal digits. */
export function trailingInt(value: string | null | undefined): number {
  if (!value) return 0;
  let n = 0;
  let base = 1;
  for (let i = value.length - 1; i >= 0; i--) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) break;
    n += (c - 48) * base;
    base *= 10;
  }
  return n;
}

/** Java `new Color(atoi(r), atoi(g), atoi(b))` for PropertySheet background. */
export function propertySheetBackground(red: string, green: string, blue: string): string | null {
  if (red === "") return null;
  return `rgb(${clampByte(leadingInt(red))}, ${clampByte(leadingInt(green))}, ${clampByte(leadingInt(blue))})`;
}
