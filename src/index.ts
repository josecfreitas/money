export interface MoneyInputOptions {
  /** Defaults to pt-BR. Digits are always 0-9. */
  locale?: string;
  /** Used for the separate currency symbol. Defaults to BRL. */
  currency?: string;
  /** Fixed decimal places, 0-20. Defaults to 2. */
  fractionDigits?: number;
  /** Maximum digits before the decimal point. Defaults to 12. */
  maxIntegerDigits?: number;
}

export interface MoneyAmount {
  /** Exact, ungrouped decimal string in major units. */
  value: string;
  /** Localized number without a currency symbol. */
  display: string;
}

function digitsOnly(text: string) {
  return text.replace(/\D/g, "").replace(/^0+/, "");
}

function decimal(whole: string, fraction: string, negative: boolean) {
  const sign = negative && /[1-9]/.test(whole + fraction) ? "-" : "";
  return sign + whole + (fraction ? "." + fraction : "");
}

function currencySymbol(locale: string, currency: string) {
  try {
    return new Intl.NumberFormat(locale, {
      numberingSystem: "latn", style: "currency", currency, currencyDisplay: "narrowSymbol",
    }).formatToParts(0).find(part => part.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

function numberFormat(locale: string, precision: number) {
  try {
    return new Intl.NumberFormat(locale, {
      numberingSystem: "latn", minimumFractionDigits: precision, maximumFractionDigits: precision,
    });
  } catch {
    return undefined;
  }
}

// Keep the same digits to the right as separators and leading padding change.
function mapCaret(text: string, position: number, display: string, discarded: number, forward: boolean) {
  // After clearing the field, the next digit must land in the minor units.
  if (!/\d/.test(text)) return display.length;
  if (text === display) return position;
  if (position === 0) return forward ? display.match(/^\p{Bidi_Control}+/u)?.[0].length ?? 0 : 0;
  let remaining = text.slice(position).replace(/\D/g, "").length - discarded;
  if (remaining <= 0) return display.length;
  let next = display.length;
  for (let i = display.length - 1; i >= 0; i--) {
    if (!/\d/.test(display[i])) continue;
    if (remaining === 0) return forward ? next : i + 1;
    next = i;
    remaining--;
  }
  return next;
}

/** Create a reusable, stateless money mask. No DOM or framework is required. */
export function createMoneyInput({
  locale = "pt-BR", currency = "BRL", fractionDigits = 2, maxIntegerDigits = 12,
}: MoneyInputOptions = {}) {
  if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > 20) {
    throw new RangeError("fractionDigits must be an integer between 0 and 20");
  }
  if (!Number.isSafeInteger(maxIntegerDigits) || maxIntegerDigits < 1) {
    throw new RangeError("maxIntegerDigits must be a positive safe integer");
  }

  const formatter = numberFormat(locale, fractionDigits);
  const limit = maxIntegerDigits + fractionDigits;

  function format(value: string): MoneyAmount {
    if (!formatter) return { value, display: value };
    // Format the whole part exactly and preserve the minus on amounts like -0.01.
    const [whole, fraction] = value.split(".");
    const parts = formatter.formatToParts(whole === "-0" ? -0 : BigInt(whole));
    const display = parts.map(part => part.type === "fraction" ? fraction : part.value).join("");
    return { value, display };
  }

  /** Load a major-unit value, treating the last dot or comma as the decimal separator. */
  function fromValue(value: string): MoneyAmount {
    const text = value.trim();
    const point = Math.max(text.lastIndexOf(","), text.lastIndexOf("."));
    const whole = digitsOnly(point < 0 ? text : text.slice(0, point)).slice(0, maxIntegerDigits) || "0";
    const tail = point < 0 ? "" : text.slice(point + 1);
    const fraction = tail.replace(/\D/g, "").slice(0, fractionDigits).padEnd(fractionDigits, "0");
    return format(decimal(whole, fraction, /^[-−]/.test(text)));
  }

  /** Read the entire field after a keystroke or paste, starting with minor units. */
  function fromInput(text: string, caret = text.length, inputType?: string) {
    const digits = digitsOnly(text);
    const padded = digits.slice(0, limit).padStart(fractionDigits + 1, "0");
    const split = padded.length - fractionDigits;
    const amount = format(decimal(padded.slice(0, split), padded.slice(split), /[-−]/.test(text)));
    const discarded = Math.max(0, digits.length - limit);
    const forward = inputType === "deleteContentForward";
    return { ...amount, caret: mapCaret(text, caret, amount.display, discarded, forward) };
  }

  /** Toggle a major-unit amount. Zero stays unsigned. */
  function toggleSign(value: string): MoneyAmount {
    const amount = fromValue(value);
    if (!/[1-9]/.test(amount.value)) return amount;
    return format(amount.value.startsWith("-") ? amount.value.slice(1) : "-" + amount.value);
  }

  return { fromValue, fromInput, toggleSign, currencySymbol: currencySymbol(locale, currency) };
}
