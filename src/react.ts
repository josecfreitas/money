"use client";

import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes } from "react";
import { createMoneyInput, type MoneyInputOptions } from "./index.js";

type InputAttributes = InputHTMLAttributes<HTMLInputElement>;
type InputHandlers = Pick<InputAttributes, "onFocus" | "onBlur" | "onKeyDown">;

type MoneyInputProps = Required<InputHandlers & Pick<InputAttributes, "onChange">> & {
  type: "text";
  inputMode: "decimal";
  autoComplete: "off";
  enterKeyHint: "done";
  value: string;
  placeholder: string;
  readOnly: boolean;
  disabled: boolean;
};

export interface UseMoneyInputOptions extends MoneyInputOptions, InputHandlers {
  /** Controlled amount in major units. */
  value: string;
  /** Update the controlled value synchronously. Omit for a read-only field. */
  onValueChange?: (value: string) => void;
  readOnly?: boolean;
  disabled?: boolean;
  /** Select the entire amount when focused. Defaults to true. */
  selectOnFocus?: boolean;
}

// React can rewrite the field even for edits that leave the amount unchanged.
function restoreSelection(input: HTMLInputElement, display: string, start: number, end = start) {
  const direction = input.selectionDirection ?? undefined;
  queueMicrotask(() => {
    if (input.matches(":focus") && input.value === display) {
      input.setSelectionRange(start, end, direction);
    }
  });
}

/** Spread inputProps onto a text input. Keep currencySymbol outside the editable text. */
export function useMoneyInput({
  value, onValueChange, currency, locale, fractionDigits, maxIntegerDigits,
  readOnly = false, disabled = false, selectOnFocus = true, onFocus, onBlur, onKeyDown,
}: UseMoneyInputOptions) {
  const [browserLocale, setBrowserLocale] = useState("pt-BR");
  const resolvedLocale = locale ?? browserLocale;
  const mask = useMemo(
    () => createMoneyInput({ currency, locale: resolvedLocale, fractionDigits, maxIntegerDigits }),
    [currency, resolvedLocale, fractionDigits, maxIntegerDigits],
  );
  const amount = mask.fromValue(value);
  const focusFrame = useRef<number | undefined>(undefined);

  function cancelFocusSelection() {
    if (focusFrame.current !== undefined) {
      cancelAnimationFrame(focusFrame.current);
      focusFrame.current = undefined;
    }
  }

  useEffect(() => {
    if (!locale) setBrowserLocale(document.documentElement.lang.trim() || navigator.language);
    return cancelFocusSelection;
  }, [locale]);

  // Keep form state in sync with noncanonical initial values and precision changes.
  const lastNormalization = useRef<{ source: string; result: string } | undefined>(undefined);
  useEffect(() => {
    if (readOnly || disabled || !onValueChange || value === amount.value) {
      lastNormalization.current = undefined;
      return;
    }
    const previous = lastNormalization.current;
    if (previous?.source === value && previous.result === amount.value) return;
    lastNormalization.current = { source: value, result: amount.value };
    onValueChange(amount.value);
  }, [value, amount.value, readOnly, disabled, onValueChange]);

  const inputProps: MoneyInputProps = {
    type: "text",
    inputMode: "decimal",
    autoComplete: "off",
    enterKeyHint: "done",
    value: amount.display,
    placeholder: mask.fromValue("0").display,
    readOnly: readOnly || !onValueChange,
    disabled,
    onFocus(event) {
      const input = event.currentTarget;
      onFocus?.(event);
      if (!selectOnFocus || event.defaultPrevented) return;
      focusFrame.current = requestAnimationFrame(() => {
        focusFrame.current = undefined;
        if (input.matches(":focus")) input.select();
      });
    },
    onBlur(event) {
      cancelFocusSelection();
      onBlur?.(event);
    },
    onChange(event) {
      cancelFocusSelection();
      const input = event.currentTarget;
      if (input.readOnly || input.disabled || !onValueChange) return;
      const type = (event.nativeEvent as InputEvent).inputType;
      const edit = mask.fromInput(input.value, input.selectionStart ?? input.value.length, type);
      if (edit.value !== amount.value) onValueChange(edit.value);
      restoreSelection(input, edit.display, edit.caret);
    },
    onKeyDown(event) {
      cancelFocusSelection();
      onKeyDown?.(event);
      const input = event.currentTarget;
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (input.readOnly || input.disabled || !onValueChange || !/^[-−]$/.test(event.key)) return;
      event.preventDefault();
      const next = mask.toggleSign(amount.value);
      if (next.value === amount.value) return;

      const delta = next.display.length - amount.display.length;
      const adjust = (point: number | null) => point ? Math.max(0, point + delta) : 0;
      const start = adjust(input.selectionStart);
      const end = adjust(input.selectionEnd);
      onValueChange(next.value);
      restoreSelection(input, next.display, start, end);
    },
  };

  return { inputProps, currencySymbol: mask.currencySymbol };
}
