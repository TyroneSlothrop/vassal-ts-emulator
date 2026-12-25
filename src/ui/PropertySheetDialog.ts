import { leadingInt } from "../model/color";
import {
  encodePropertySheetState,
  formatTickValue,
  isTickField,
  parsePropertySheetFields,
  parsePropertySheetValues,
  parseTickPanel,
  PS_COMMIT_IMMEDIATELY,
  PS_COMMIT_ON_APPLY,
  PS_LABEL_ONLY_STATE,
  PS_SPINNER,
  PS_TEXT_AREA,
  PS_TEXT_FIELD,
  toggleTickValue,
  type PropertySheetField,
} from "../model/propertysheet";

export interface PropertySheetDialogOptions {
  title: string;
  definition: string;
  state: string;
  commitStyle: number;
  /** CSS color for the form pane (Java PropertySheet background). */
  background: string | null;
  /** Called when the encoded state differs from the last committed state. */
  onCommit: (state: string) => void;
  onClosed?: () => void;
}

interface TickWidget {
  fieldType: number;
  ticks: number;
  max: number;
  showValue: boolean;
  showMax: boolean;
  valueInput: HTMLInputElement | null;
  maxInput: HTMLInputElement | null;
  marks: HTMLElement;
}

interface FieldRow {
  field: PropertySheetField;
  kind: "text" | "textarea" | "spinner" | "ticks" | "label";
  input: HTMLInputElement | HTMLTextAreaElement | null;
  tick: TickWidget | null;
}

let dialogSeq = 0;

/**
 * Browser form for a `propertysheet;` trait — ports Java PropertySheet's
 * JDK PropertySheetDialog: a scrolling two-column form with Text, multi-line
 * TextArea, Label Only section labels, TickPanel fields (including the single
 * tick checkbox) and Spinner controls. Commit behavior follows the trait's
 * commitStyle (Every Keystroke / Apply or Enter / Close Window or Enter).
 */
export class PropertySheetDialog {
  readonly backdrop: HTMLElement;
  readonly el: HTMLElement;
  private shown = false;
  private committedState: string;
  private rows: FieldRow[] = [];
  private applyBtn: HTMLButtonElement | null = null;
  private readonly dialogId: string;
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }
  };

  constructor(private readonly opts: PropertySheetDialogOptions) {
    this.committedState = opts.state;
    this.dialogId = `ps-${++dialogSeq}`;

    this.backdrop = document.createElement("div");
    this.backdrop.className = "ps-backdrop";

    this.el = document.createElement("div");
    this.el.className = "ps-dialog";
    this.el.setAttribute("role", "dialog");
    this.el.setAttribute("aria-modal", "true");
    this.el.setAttribute("aria-label", opts.title || "Property Sheet");
    this.el.dataset.dialogId = this.dialogId;

    const header = document.createElement("header");
    header.className = "ps-titlebar";
    const title = document.createElement("span");
    title.className = "ps-title";
    title.textContent = opts.title || "Property Sheet";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ps-close";
    closeBtn.title = "Close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", () => this.close());
    header.append(title, closeBtn);
    this.el.appendChild(header);

    const body = document.createElement("div");
    body.className = "ps-body";
    const form = document.createElement("div");
    form.className = "ps-form";
    if (opts.background) {
      form.style.background = opts.background;
      form.classList.toggle("ps-form-light", isLightColor(opts.background));
    }
    const fields = parsePropertySheetFields(opts.definition);
    const values = parsePropertySheetValues(fields, opts.state);
    fields.forEach((field, index) => {
      this.buildField(form, field, values[index] ?? "", index);
    });
    body.appendChild(form);
    this.el.appendChild(body);

    if (opts.commitStyle === PS_COMMIT_ON_APPLY) {
      const footer = document.createElement("div");
      footer.className = "ps-footer";
      this.applyBtn = document.createElement("button");
      this.applyBtn.type = "button";
      this.applyBtn.className = "ps-btn";
      this.applyBtn.textContent = "Apply";
      this.applyBtn.disabled = true;
      this.applyBtn.addEventListener("click", () => {
        this.commit();
        this.setApplyEnabled(false);
      });
      const close = document.createElement("button");
      close.type = "button";
      close.className = "ps-btn";
      close.textContent = "Close";
      close.addEventListener("click", () => this.close());
      footer.append(this.applyBtn, close);
      this.el.appendChild(footer);
    }

    this.backdrop.appendChild(this.el);
  }

  isOpen(): boolean {
    return this.shown;
  }

  open(): void {
    if (this.shown) {
      this.focus();
      return;
    }
    this.shown = true;
    document.body.appendChild(this.backdrop);
    document.addEventListener("keydown", this.onKeyDown, true);
    this.backdrop.querySelector<HTMLElement>(".ps-body")?.scrollTo?.(0, 0);
    this.focus();
  }

  focus(): void {
    if (!this.shown) return;
    const first = this.el.querySelector<HTMLElement>("input:not([disabled]), textarea:not([disabled])");
    first?.focus();
  }

  close(): void {
    if (!this.shown) return;
    // Java PropertySheetDialog.windowClosing: save state on close for every
    // commit style (including Close button of the Apply variant).
    this.commit();
    this.shown = false;
    document.removeEventListener("keydown", this.onKeyDown, true);
    this.backdrop.remove();
    this.opts.onClosed?.();
  }

  private buildField(form: HTMLElement, field: PropertySheetField, raw: string, index: number): void {
    if (field.type === PS_TEXT_AREA) {
      const row = document.createElement("div");
      row.className = "ps-row ps-row-wide";
      if (field.name) {
        const label = document.createElement("label");
        label.className = "ps-label";
        label.htmlFor = `${this.dialogId}-f${index}`;
        label.textContent = field.name;
        row.appendChild(label);
      }
      const area = document.createElement("textarea");
      area.className = "ps-input ps-textarea";
      area.id = `${this.dialogId}-f${index}`;
      area.rows = 4;
      area.value = raw.replace(/\|/g, "\n");
      area.addEventListener("input", () => this.fieldChanged());
      row.appendChild(area);
      form.appendChild(row);
      this.rows.push({ field, kind: "textarea", input: area, tick: null });
      return;
    }

    if (field.type === PS_TEXT_FIELD || field.type === PS_SPINNER) {
      const row = document.createElement("div");
      row.className = "ps-row";
      form.appendChild(row);
      row.appendChild(this.labelFor(field, `${this.dialogId}-f${index}`));
      const input = document.createElement("input");
      input.className = "ps-input" + (field.type === PS_SPINNER ? " ps-spinner" : "");
      input.id = `${this.dialogId}-f${index}`;
      input.type = field.type === PS_SPINNER ? "number" : "text";
      if (field.type === PS_SPINNER) input.step = "1";
      input.value = raw;
      input.addEventListener("input", () => this.fieldChanged());
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.commitAndDisableApply();
        }
      });
      row.appendChild(input);
      this.rows.push({
        field,
        kind: field.type === PS_SPINNER ? "spinner" : "text",
        input,
        tick: null,
      });
      return;
    }

    if (isTickField(field.type)) {
      const row = document.createElement("div");
      row.className = "ps-row";
      form.appendChild(row);
      row.appendChild(this.labelFor(field, ""));
      const parsed = parseTickPanel(field.type, raw);
      const tick: TickWidget = {
        fieldType: field.type,
        ticks: parsed.ticks,
        max: parsed.max,
        showValue: parsed.showValue,
        showMax: parsed.showMax,
        valueInput: null,
        maxInput: null,
        marks: document.createElement("div"),
      };
      const wrap = document.createElement("div");
      wrap.className = "ps-tick";

      if (tick.showValue) {
        const val = document.createElement("input");
        val.type = "text";
        val.inputMode = "numeric";
        val.className = "ps-input ps-tick-val";
        val.value = String(tick.ticks);
        val.setAttribute("aria-label", `${field.name || "Value"} current value`);
        val.addEventListener("input", () => {
          const num = leadingInt(val.value);
          if (tick.ticks === 0 && tick.max === 0 && num > 0) tick.max = num;
          tick.ticks = Math.max(0, Math.min(tick.max, num));
          this.syncTick(tick, val);
          this.fieldChanged();
        });
        val.addEventListener("blur", () => {
          val.value = String(tick.ticks);
        });
        val.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            this.commitAndDisableApply();
          }
        });
        tick.valueInput = val;
        wrap.appendChild(val);
      }
      if (tick.showValue && tick.showMax) {
        const sep = document.createElement("span");
        sep.className = "ps-tick-sep";
        sep.textContent = "/";
        wrap.appendChild(sep);
      }
      if (tick.showMax) {
        const maxInput = document.createElement("input");
        maxInput.type = "text";
        maxInput.inputMode = "numeric";
        maxInput.className = "ps-input ps-tick-max";
        maxInput.value = String(tick.max);
        maxInput.setAttribute("aria-label", `${field.name || "Value"} maximum`);
        maxInput.addEventListener("input", () => {
          tick.max = Math.max(0, leadingInt(maxInput.value));
          tick.ticks = Math.min(tick.ticks, tick.max);
          this.syncTick(tick, maxInput);
          this.fieldChanged();
        });
        maxInput.addEventListener("blur", () => {
          maxInput.value = String(tick.max);
        });
        maxInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            this.commitAndDisableApply();
          }
        });
        tick.maxInput = maxInput;
        wrap.appendChild(maxInput);
      }

      tick.marks.className = "ps-tick-marks";
      wrap.appendChild(tick.marks);
      this.renderTickMarks(tick);
      row.appendChild(wrap);
      this.rows.push({ field, kind: "ticks", input: null, tick });
      return;
    }

    // LABEL_ONLY and unknown field types: Java shows the field name as a
    // full-width JLabel and encodes "Unknown" in that state slot on save.
    this.rows.push({ field, kind: "label", input: null, tick: null });
    if (field.name) {
      const section = document.createElement("div");
      section.className = "ps-section";
      section.textContent = field.name;
      form.appendChild(section);
    }
  }

  private labelFor(field: PropertySheetField, htmlFor: string): HTMLElement {
    if (field.name) {
      const label = document.createElement("label");
      label.className = "ps-label";
      if (htmlFor) label.htmlFor = htmlFor;
      label.textContent = field.name;
      return label;
    }
    const spacer = document.createElement("span");
    spacer.className = "ps-label";
    return spacer;
  }

  private renderTickMarks(tick: TickWidget): void {
    tick.marks.innerHTML = "";
    if (tick.max <= 1) {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "ps-tick-checkbox";
      cb.checked = tick.ticks > 0;
      cb.setAttribute("aria-label", `${tick.ticks}/${tick.max}`);
      cb.addEventListener("change", () => {
        if (tick.max <= 0) tick.max = 1;
        tick.ticks = cb.checked ? 1 : 0;
        tick.ticks = Math.max(0, Math.min(tick.max, tick.ticks));
        this.syncTick(tick, null);
        this.fieldChanged();
      });
      tick.marks.appendChild(cb);
      return;
    }
    const shown = Math.min(tick.max, 64);
    for (let i = 1; i <= shown; i++) {
      const mark = document.createElement("button");
      mark.type = "button";
      mark.className = "ps-tick-mark" + (i <= tick.ticks ? " filled" : "");
      mark.dataset.tick = String(i);
      mark.setAttribute("aria-label", `${i}/${tick.max}`);
      mark.title = `${tick.ticks}/${tick.max}`;
      mark.addEventListener("click", () => {
        tick.ticks = toggleTickValue(tick.ticks, tick.max, i);
        this.syncTick(tick, null);
        this.fieldChanged();
      });
      tick.marks.appendChild(mark);
    }
  }

  private syncTick(tick: TickWidget, exclude: HTMLInputElement | null): void {
    if (tick.valueInput && tick.valueInput !== exclude) {
      tick.valueInput.value = String(tick.ticks);
    }
    if (tick.maxInput && tick.maxInput !== exclude) {
      tick.maxInput.value = String(tick.max);
    }
    this.renderTickMarks(tick);
  }

  private fieldChanged(): void {
    if (this.opts.commitStyle === PS_COMMIT_IMMEDIATELY) {
      this.commit();
    } else if (this.opts.commitStyle === PS_COMMIT_ON_APPLY) {
      this.setApplyEnabled(true);
    }
  }

  /** Java PropertySheetDialog.actionPerformed (Enter in a text field). */
  private commitAndDisableApply(): void {
    this.commit();
    if (this.opts.commitStyle === PS_COMMIT_ON_APPLY) this.setApplyEnabled(false);
  }

  private setApplyEnabled(enabled: boolean): void {
    if (this.applyBtn) this.applyBtn.disabled = !enabled;
  }

  /** Port of PropertySheet.updateStateFromFields. */
  private commit(): void {
    const values: string[] = [];
    for (const row of this.rows) {
      if (row.kind === "label") {
        values.push(PS_LABEL_ONLY_STATE);
        continue;
      }
      if (row.kind === "ticks" && row.tick) {
        values.push(formatTickValue(row.tick.ticks, row.tick.max));
        continue;
      }
      const raw = row.input?.value ?? "";
      values.push(raw.replace(/\n/g, "|"));
    }
    const next = encodePropertySheetState(values);
    if (next === this.committedState) return;
    this.committedState = next;
    this.opts.onCommit(next);
  }
}

function isLightColor(css: string): boolean {
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(css);
  if (!m) return false;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}
