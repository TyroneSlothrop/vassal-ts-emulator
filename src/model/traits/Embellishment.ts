import { SequenceDecoder } from "../../vmod/sequence";
import type { GamePiece, KeyCommand, LayerImage, Trait } from "../piece";
import { keyStrokeFromChar, parseKeyStroke, type KeyStroke } from "../keystroke";
import { evaluateValue } from "../../vmod/expression";

/**
 * `emb2;...` — the Layer trait: how pieces cycle equipment states and
 * status-effect overlays. We parse the fields needed to draw the
 * current level image and to offer Activate / Increase (up) / Decrease (down).
 *
 * State: an integer `value`. |value| is the 1-based level; value <= 0 means the
 * layer is inactive (nothing drawn).
 */
export class Embellishment implements Trait {
  readonly id = "emb2;";
  private activateCommand = "";
  private upCommand = "";
  private downCommand = "";
  private xOff = 0;
  private yOff = 0;
  private scale = 1;
  private images: string[] = [""];
  private levelNames: string[] = [];
  private loop = true;
  private activateKey: KeyStroke | null = null;
  private upKey: KeyStroke | null = null;
  private downKey: KeyStroke | null = null;
  private alwaysActive = false;
  private firstLevel = 1;
  /** Layer name: exposes $name_Level$/_Active/_Name/_Image properties. */
  private name = "";
  /** drawUnderneathWhenSelected: excluded from the piece's hit/selection shape
   *  (Java Embellishment.getShape skips these layers). */
  private underneath = false;

  /** Current level value; |value| = level (1-based), <=0 means inactive. */
  private value = 0;

  /** Property name / BeanShell expression to follow (e.g. "{((SoldierStatusID == 2) ? 1 : 2)}" or "SoldierStatusID") */
  public propertyName = "";

  /** Whether this layer follows a property to determine its active level. */
  public followProperty = false;

  constructor(type: string) {
    const st = new SequenceDecoder(type.substring(this.id.length), ";");
    this.activateCommand = st.nextTokenOr("");
    const activateMods = st.nextInt(128);
    const activateKeyCh = st.nextTokenOr("A");
    this.upCommand = st.nextTokenOr("");
    const upMods = st.nextInt(128);
    const upKeyCh = st.nextTokenOr("");
    this.downCommand = st.nextTokenOr("");
    const downMods = st.nextInt(128);
    const downKeyCh = st.nextTokenOr("");
    st.nextTokenOr(""); // resetCommand
    st.nextTokenOr(""); // resetKey (named)
    st.nextTokenOr("1"); // resetLevel
    this.underneath = st.nextBoolean(false); // drawUnderneathWhenSelected
    this.xOff = st.nextInt(0);
    this.yOff = st.nextInt(0);
    this.images = st.nextStringArray(1);
    this.levelNames = st.nextStringArray(this.images.length);
    this.loop = st.nextBoolean(true);
    this.name = st.nextTokenOr("");
    st.nextTokenOr(""); // rndKey
    st.nextTokenOr(""); // rndText
    this.followProperty = st.nextBoolean(false); // followProperty boolean
    this.propertyName = st.nextTokenOr(""); // propertyName token (may be {…} BeanShell expression)
    this.firstLevel = st.nextInt(1); // firstLevelValue
    const version = st.nextInt(0);
    this.alwaysActive = st.nextBoolean(true);
    // v1+ explicit keystrokes supersede the char+mods form
    const activateKs = st.nextTokenOr("");
    const upKs = st.nextTokenOr("");
    const downKs = st.nextTokenOr("");
    st.nextTokenOr(""); // description
    this.scale = st.hasMoreTokens() ? st.nextDouble(1) || 1 : 1;

    if (version >= 1) {
      this.activateKey = parseKeyStroke(activateKs);
      this.upKey = parseKeyStroke(upKs);
      this.downKey = parseKeyStroke(downKs);
    } else {
      this.activateKey = keyStrokeFromChar(activateKeyCh, activateMods);
      this.upKey = keyStrokeFromChar(upKeyCh, upMods);
      this.downKey = keyStrokeFromChar(downKeyCh, downMods);
    }
  }

  setState(s: string): void {
    // Java: value>0 = active level, value<0 = inactive (level remembered).
    // alwaysActive only seeds the initial value (Embellishment constructor).
    const n = parseInt(s, 10);
    this.value = Number.isNaN(n)
      ? (this.alwaysActive ? Math.max(1, this.firstLevel) : -Math.max(1, this.firstLevel))
      : n;
  }
  getState(): string {
    return String(this.value);
  }

  /** every level image name (all levels, not just the active one). */
  allImages(): string[] {
    return this.images.filter(Boolean);
  }

  isActive(): boolean {
    return this.value > 0;
  }
  level(): number {
    const l = Math.abs(this.value);
    return l >= 1 ? l : 1; // 1-based; default to first level
  }

  private evaluatingLevel = false;

  /** Evaluate the followProperty expression against the piece's properties and set value.
   *  lookup: (key: string) => string | null — typically piece.getProperty(key)
   *  This mirrors Java Embellishment.checkPropertyLevel().
   */
  evaluateLevel(lookup: (key: string) => string | null): void {
    if (!this.followProperty || this.propertyName.length === 0) return;
    if (this.evaluatingLevel) return;
    this.evaluatingLevel = true;
    try {
      this.evaluateLevelInner(lookup);
    } finally {
      this.evaluatingLevel = false;
    }
  }

  private evaluateLevelInner(lookup: (key: string) => string | null): void {
    // Java Expression.createSimplePropertyExpression: a `{…}` token is a
    // BeanShell expression, anything else is a plain property name.
    const pn = this.propertyName.trim();
    let evaluated: string | null;
    if (pn.startsWith("{") && pn.endsWith("}")) {
      evaluated = evaluateValue(pn, lookup);
    } else {
      evaluated = lookup(pn);
    }
    // Java: a null/empty value falls back to firstLevelValue.
    if (evaluated == null || evaluated === "") evaluated = String(this.firstLevel);

    let level: number;
    try {
      const val = parseInt(evaluated, 10);
      if (Number.isNaN(val)) {
        // fallback: treat non-numeric as firstLevelValue → level 1
        level = this.firstLevel;
      } else {
        // Java: int v = Integer.parseInt(val) - firstLevelValue + 1;
        //       if (v <= 0) v = 1; if (v > nValues) v = nValues;
        level = val - this.firstLevel + 1;
        if (level <= 0) level = 1;
        const n = this.images.length;
        if (n > 0 && level > n) level = n;
      }
    } catch {
      level = this.firstLevel;
    }

    // Java: value = isActive() ? v : -v;
    // After evaluation, value drives active state: positive = active level, inactive = -level.
    this.value = this.isActive() ? level : -level;
  }

  /**
   * Java Embellishment.getProperty: layer name exposes `<name>_Level`,
   * `<name>_Active`, `<name>_Name` and `<name>_Image`.
   */
  getProperty(key: string, piece?: GamePiece): string | null {
    if (piece && this.followProperty) {
      this.evaluateLevel((k) => piece.getProperty(k));
    }
    if (key === this.name + "_Image") {
      return this.isActive() ? this.images[this.level() - 1] ?? "" : "";
    }
    if (key === this.name + "_Name") {
      return this.isActive() ? stripNameMarker(this.levelNames[this.level() - 1] ?? "") : "";
    }
    if (key === this.name + "_Level") return String(this.value);
    if (key === this.name + "_Active") return String(this.isActive());
    return null;
  }

  /**
   * Java Embellishment.getName(true): level names use '+' as a prefix/suffix
   * marker around the inner localized name (`+ (stand)` appends " (stand)";
   * `smoke +` prepends "smoke "; a plain name replaces the inner name).
   */
  localizedName(piece: GamePiece, inner: string): string {
    this.evaluateLevel((k) => piece.getProperty(k));
    const idx = this.value - 1;
    const cname = this.value > 0 && idx >= 0 && idx < this.levelNames.length
      ? this.levelNames[idx]
      : "";
    if (!cname) return inner;
    const parts = cname.split("+");
    const first = parts[0] ?? "";
    if (parts.length > 1) {
      const second = parts[1] ?? "";
      if (first.length === 0) return inner + second;
      return first + inner;
    }
    return first;
  }

  /** Render the active layer images for this emb2 trait.
   *  Note: followProperty evaluation is the responsibility of the caller
   *  (activeLayers in piece.ts), which has piece context for property lookup.
   *  This method uses the stored value set by the caller.
   */
  layerImages(): LayerImage[] {
    if (!this.isActive()) return [];
    const idx = this.level() - 1;
    const name = this.images[idx];
    if (!name) return [];
    return [{ name, xOff: this.xOff, yOff: this.yOff, scale: this.scale, underneath: this.underneath }];
  }

  setLevel(newLevel: number): void {
    const n = this.images.length;
    if (this.loop) {
      newLevel = ((newLevel - 1 + n) % n) + 1;
    } else {
      newLevel = Math.max(1, Math.min(n, newLevel));
    }
    this.value = this.isActive() ? newLevel : -newLevel;
  }

  keyCommands(_piece: GamePiece): KeyCommand[] {
    const out: KeyCommand[] = [];
    // Menu names are the module's own, verbatim — Java only lists commands
    // with non-empty text; empty-named ones stay keyboard-only here.
    // Embellishment.myGetKeyCommands: an alwaysActive layer never offers
    // Activate (it is permanently shown; activation is meaningless).
    if (!this.alwaysActive && (this.activateKey || this.activateCommand)) {
      out.push({
        name: this.activateCommand,
        stroke: this.activateKey,
        perform: () => {
          this.value = this.isActive() ? -this.level() : this.level() || 1;
          return true;
        },
      });
    }
    if (this.images.length > 1 && (this.upKey || this.upCommand)) {
      out.push({
        name: this.upCommand,
        stroke: this.upKey,
        perform: () => {
          this.setLevel(this.level() + 1);
          return true;
        },
      });
    }
    if (this.images.length > 1 && (this.downKey || this.downCommand)) {
      out.push({
        name: this.downCommand,
        stroke: this.downKey,
        perform: () => {
          this.setLevel(this.level() - 1);
          return true;
        },
      });
    }
    return out;
  }
}

/** Level names carry a +prefix/+suffix marker char; the property strips it. */
function stripNameMarker(levelName: string): string {
  if (levelName.startsWith("+")) return levelName.substring(1);
  if (levelName.endsWith("+")) return levelName.substring(0, levelName.length - 1);
  return levelName;
}