import { StrictMode, useEffect, useState } from "react";
import { useMoneyInput } from "@josecfreitas/money/react";

function Field() {
  const [value, setValue] = useState("42.00");
  const [locale, setLocale] = useState<string>();
  const [locked, setLocked] = useState(false);
  const { inputProps, currencySymbol } = useMoneyInput({
    value, locale, readOnly: locked,
    onValueChange(next) {
      window.changes.push(next);
      setValue(next);
    },
    onKeyDown(event) {
      if (event.shiftKey) event.preventDefault();
    },
    onFocus: () => window.events.push("focus"),
    onBlur: () => window.events.push("blur"),
  });

  useEffect(() => {
    window.field = { value, setValue, setLocale, setLocked };
  }, [value]);

  return <>
    <span>{currencySymbol}</span>
    <label>Amount <input {...inputProps} /></label>
    <output>{value}</output>
  </>;
}

declare global {
  interface Window {
    field: {
      value: string;
      setValue(value: string): void;
      setLocale(locale: string): void;
      setLocked(locked: boolean): void;
    };
    changes: string[];
    events: string[];
  }
}

export const app = <StrictMode><Field /></StrictMode>;
