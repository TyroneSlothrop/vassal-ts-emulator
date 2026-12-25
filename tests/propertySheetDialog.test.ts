// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { PropertySheetDialog } from "../src/ui/PropertySheetDialog";
import {
  PS_COMMIT_IMMEDIATELY,
  PS_COMMIT_ON_APPLY,
  PS_COMMIT_ON_CLOSE,
} from "../src/model/propertysheet";

// Stock PropertySheet encoding: definition fields are `<typeDigit><name>`
// joined by `~`; state values follow the same order.
const DEFINITION = "0Name~0Rank~3Ticks~1Details~2Notes~7Speed";
const STATE = "Alice~Captain~3/5~Line1|Line2~Unknown~2";

function makeDialog(commitStyle: number = PS_COMMIT_IMMEDIATELY) {
  const onCommit = vi.fn();
  const dialog = new PropertySheetDialog({
    title: "Sheet",
    definition: DEFINITION,
    state: STATE,
    commitStyle,
    background: null,
    onCommit,
  });
  return { dialog, onCommit };
}

function textInput(dialog: PropertySheetDialog): HTMLInputElement {
  return dialog.el.querySelector(
    'input[type="text"]',
  ) as HTMLInputElement;
}

describe("PropertySheetDialog", () => {
  it("renders text, textarea, tick marks, label-only and spinner rows", () => {
    const { dialog } = makeDialog();

    // Rows: Name, Rank, Ticks, Details (textarea), Speed; Notes is
    // label-only and renders as a section.
    expect(dialog.el.querySelectorAll(".ps-row").length).toBe(5);

    // Two text inputs (Name, Rank) and one spinner (Speed).
    expect(dialog.el.querySelectorAll('input[type="text"]').length).toBe(2);
    expect(dialog.el.querySelector("input.ps-spinner")).not.toBeNull();

    // Multi-line text: `|` is the stored line delimiter.
    const area = dialog.el.querySelector("textarea.ps-textarea");
    expect(area).not.toBeNull();
    expect((area as HTMLTextAreaElement).value).toBe("Line1\nLine2");

    // TickPanel with max=5: five mark buttons, first three filled.
    const marks = Array.from(dialog.el.querySelectorAll(".ps-tick-mark"));
    expect(marks.length).toBe(5);
    for (let i = 0; i < 3; i++) {
      expect(marks[i].classList.contains("filled")).toBe(true);
    }
    for (let i = 3; i < 5; i++) {
      expect(marks[i].classList.contains("filled")).toBe(false);
    }

    // Label-only field renders as a full-width section.
    const section = dialog.el.querySelector(".ps-section");
    expect(section?.textContent).toBe("Notes");
  });

  it("exposes value/max inputs for TICKS_VAL and TICKS_VALMAX fields", () => {
    const onCommit = vi.fn();
    const dialog = new PropertySheetDialog({
      title: "Sheet",
      definition: "0Name~5Ticks~6Both",
      state: "x~2/4~2/4",
      commitStyle: PS_COMMIT_IMMEDIATELY,
      background: null,
      onCommit,
    });
    // TICKS_VAL (5) shows a value input; TICKS_VALMAX (6) shows value+max.
    expect(dialog.el.querySelectorAll("input.ps-tick-val").length).toBe(2);
    expect(dialog.el.querySelectorAll("input.ps-tick-max").length).toBe(1);
    const maxInput = dialog.el.querySelector(
      "input.ps-tick-max",
    ) as HTMLInputElement;
    expect(maxInput.value).toBe("4");
  });

  it("commits immediately when a text field changes (commitStyle Immediate)", () => {
    const { dialog, onCommit } = makeDialog();
    const input = textInput(dialog);
    input.value = "Bob";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toBe(
      "Bob~Captain~3/5~Line1|Line2~Unknown~2",
    );
  });

  it("toggles tick marks via clicks (TickPanel mouseClicked semantics)", () => {
    const { dialog, onCommit } = makeDialog();
    const marks = Array.from(dialog.el.querySelectorAll(".ps-tick-mark"));
    const first = marks.find(
      (m) => (m as HTMLElement).dataset.tick === "1",
    ) as HTMLElement;
    // 3/5 -> click 1: selects tick 1.
    first.click();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toContain("1/5");
    // Clicking the already-selected tick clears it.
    first.click();
    expect(onCommit.mock.calls[1][0]).toContain("0/5");
  });

  it("renders a checkbox for tick fields with max<=1", () => {
    const onCommit = vi.fn();
    const dialog = new PropertySheetDialog({
      title: "Sheet",
      definition: "3Flags",
      state: "0/1",
      commitStyle: PS_COMMIT_IMMEDIATELY,
      background: null,
      onCommit,
    });
    const cb = dialog.el.querySelector(
      "input.ps-tick-checkbox",
    ) as HTMLInputElement;
    expect(cb).not.toBeNull();
    expect(cb.checked).toBe(false);
    cb.checked = true;
    cb.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toBe("1/1");
    cb.checked = false;
    cb.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onCommit.mock.calls[1][0]).toBe("0/1");
  });

  it("delays commit until Apply for ON_APPLY", () => {
    const { dialog, onCommit } = makeDialog(PS_COMMIT_ON_APPLY);
    const input = textInput(dialog);
    input.value = "Bob";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onCommit).not.toHaveBeenCalled();

    // Changing a field enables the Apply button.
    const applyBtn = dialog.el.querySelector(
      ".ps-footer .ps-btn",
    ) as HTMLButtonElement;
    expect(applyBtn).not.toBeNull();
    expect(applyBtn.disabled).toBe(false);

    applyBtn.click();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toBe(
      "Bob~Captain~3/5~Line1|Line2~Unknown~2",
    );
  });

  it("Enter in a text field commits and disables Apply (ON_APPLY)", () => {
    const { dialog, onCommit } = makeDialog(PS_COMMIT_ON_APPLY);
    const input = textInput(dialog);
    input.value = "Bob";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onCommit).not.toHaveBeenCalled();

    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toBe(
      "Bob~Captain~3/5~Line1|Line2~Unknown~2",
    );
    const applyBtn = dialog.el.querySelector(
      ".ps-footer .ps-btn",
    ) as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);
  });

  it("ON_CLOSE saves state only on close (Escape)", () => {
    const { dialog, onCommit } = makeDialog(PS_COMMIT_ON_CLOSE);
    const input = textInput(dialog);
    input.value = "Bob";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onCommit).not.toHaveBeenCalled();

    dialog.open();
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toBe(
      "Bob~Captain~3/5~Line1|Line2~Unknown~2",
    );
    expect(dialog.isOpen()).toBe(false);
  });

  it("textarea input changes commit immediately and keep `|` line breaks", () => {
    const { dialog, onCommit } = makeDialog();
    const area = dialog.el.querySelector(
      "textarea.ps-textarea",
    ) as HTMLTextAreaElement;
    area.value = "Line1\nLine2\nLine3";
    area.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toContain(
      "Line1|Line2|Line3",
    );
  });
});
