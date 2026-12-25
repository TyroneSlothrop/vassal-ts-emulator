import type { LabelStyle } from "./piece";

/** Map Java logical font names to portable CSS font stacks. */
export function cssFontFamily(family: string): string {
  const name = family.trim().toLowerCase();
  if (name === "monospaced" || name === "courier" || name === "courier new") {
    return "ui-monospace, Menlo, Consolas, monospace";
  }
  if (name === "serif" || name === "timesroman" || name === "times new roman") {
    return "Georgia, 'Times New Roman', serif";
  }
  if (name === "dialog" || name === "dialoginput" || name === "sansserif" || name === "helvetica" || !name) {
    return "system-ui, -apple-system, 'Segoe UI', sans-serif";
  }
  const safe = family.replace(/["'\\]/g, "");
  return `'${safe}', sans-serif`;
}

/** Canvas font shorthand for a Java Labeler font. */
export function labelCssFont(style: LabelStyle, extraScale = 1): string {
  const size = Math.max(1, style.fontSize * extraScale);
  const italic = (style.fontStyle & 2) !== 0 ? "italic " : "";
  const bold = (style.fontStyle & 1) !== 0 ? "bold " : "";
  return `${italic}${bold}${size}px ${cssFontFamily(style.fontFamily)}`;
}
