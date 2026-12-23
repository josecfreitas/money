import { createMoneyInput, type MoneyAmount, type MoneyInputOptions } from "./index.js";

export interface BindMoneyInputOptions extends MoneyInputOptions {
  /** A major-unit value. Defaults to the field's current value. */
  value?: string;
  /** Called when a user edit changes the normalized amount. */
  onValueChange?: (value: string) => void;
}

/** Attach the mask to an existing text input without creating markup or styles. */
export function bindMoneyInput(input: HTMLInputElement, options: BindMoneyInputOptions = {}) {
  if (input.type !== "text") throw new TypeError("Expected an input of type text");
  const view = input.ownerDocument.defaultView;
  const locale = options.locale ?? (input.ownerDocument.documentElement.lang.trim() || view?.navigator.language);
  const mask = createMoneyInput({ ...options, locale });
  let current = mask.fromValue(options.value ?? input.value);
  input.value = current.display;

  let focusFrame: number | undefined;
  function cancelSelection() {
    if (focusFrame !== undefined) view?.cancelAnimationFrame(focusFrame);
    focusFrame = undefined;
  }

  function onFocus() {
    focusFrame = view?.requestAnimationFrame(() => {
      focusFrame = undefined;
      if (input.matches(":focus")) input.select();
    });
  }

  function applyEdit(amount: MoneyAmount, start: number, end = start) {
    const changed = amount.value !== current.value;
    const direction = input.selectionDirection ?? undefined;
    current = amount;
    if (input.value !== amount.display) {
      input.value = amount.display;
      input.setSelectionRange(start, end, direction);
    }
    if (changed) options.onValueChange?.(amount.value);
  }

  function onInput(event: Event) {
    cancelSelection();
    const edit = event as InputEvent;
    if (edit.isComposing || input.readOnly || input.disabled) return;
    const next = mask.fromInput(input.value, input.selectionStart ?? input.value.length, edit.inputType);
    applyEdit(next, next.caret);
  }

  function onKeyDown(event: KeyboardEvent) {
    cancelSelection();
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (input.readOnly || input.disabled || !/^[-−]$/.test(event.key)) return;
    event.preventDefault();
    const next = mask.toggleSign(current.value);
    const delta = next.display.length - current.display.length;
    const adjust = (point: number | null) => point ? Math.max(0, point + delta) : 0;
    applyEdit(next, adjust(input.selectionStart), adjust(input.selectionEnd));
  }

  input.addEventListener("focus", onFocus);
  input.addEventListener("blur", cancelSelection);
  input.addEventListener("input", onInput);
  input.addEventListener("compositionend", onInput);
  input.addEventListener("keydown", onKeyDown);

  return {
    get value() { return current.value; },
    setValue(value: string) {
      cancelSelection();
      current = mask.fromValue(value);
      input.value = current.display;
    },
    destroy() {
      cancelSelection();
      input.removeEventListener("focus", onFocus);
      input.removeEventListener("blur", cancelSelection);
      input.removeEventListener("input", onInput);
      input.removeEventListener("compositionend", onInput);
      input.removeEventListener("keydown", onKeyDown);
    },
  };
}
