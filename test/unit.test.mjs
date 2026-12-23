import assert from "node:assert/strict";
import test from "node:test";
import { createMoneyInput } from "@josecfreitas/money";

const brl = createMoneyInput();

test("a stored value uses major units and typing starts in cents", () => {
  assert.equal(brl.currencySymbol, "R$");
  assert.deepEqual(brl.fromValue("42"), { value: "42.00", display: "42,00" });
  let text = "";
  for (const [key, value, display] of [
    ["1", "0.01", "0,01"], ["2", "0.12", "0,12"], ["3", "1.23", "1,23"],
    ["4", "12.34", "12,34"], ["5", "123.45", "123,45"], ["6", "1234.56", "1.234,56"],
  ]) {
    const edit = brl.fromInput(text + key);
    assert.deepEqual(edit, { value, display, caret: display.length });
    text = edit.display;
  }
  assert.equal(brl.fromInput(text.slice(0, -1)).value, "123.45");
});

test("paste uses every digit and ignores separators, spaces and currency symbols", () => {
  assert.equal(brl.fromInput("R$ 1.234,56").value, "1234.56");
  assert.equal(brl.fromInput("12,3").value, "1.23");
  assert.equal(brl.fromInput("−$1,234.56").value, "-1234.56");
  assert.equal(brl.fromInput("text").value, "0.00");
  assert.deepEqual(brl.fromInput(""), { value: "0.00", display: "0,00", caret: 4 });
});

test("major units use the last separator and truncate extra decimal places", () => {
  assert.equal(brl.fromValue("1.234,5").value, "1234.50");
  assert.equal(brl.fromValue("1,234.567").value, "1234.56");
  assert.equal(brl.fromValue(" -.05 ").value, "-0.05");
  assert.equal(brl.fromValue("").value, "0.00");
});

test("minus toggles nonzero values, including negative cents", () => {
  assert.deepEqual(brl.toggleSign("0.01"), { value: "-0.01", display: "-0,01" });
  assert.equal(brl.toggleSign("-0.01").value, "0.01");
  assert.equal(brl.toggleSign("0").value, "0.00");
  assert.equal(brl.fromInput("-000").value, "0.00");
  assert.equal(brl.fromValue("-0.009").value, "0.00");
});

test("precision is explicit and independent of the currency label", () => {
  const usd = createMoneyInput({ currency: "USD", locale: "en-US" });
  assert.equal(usd.currencySymbol, "$");
  assert.equal(usd.fromInput("123456").display, "1,234.56");
  const yen = createMoneyInput({ currency: "JPY", locale: "ja-JP", fractionDigits: 0 });
  assert.equal(yen.fromInput("1234").display, "1,234");
  assert.equal(yen.fromValue("-42.5").value, "-42");
  assert.equal(createMoneyInput({ fractionDigits: 3 }).fromInput("42").value, "0.042");
});

test("padding does not consume the digit budget", () => {
  const small = createMoneyInput({ maxIntegerDigits: 1 });
  assert.equal(small.fromInput("0,012").value, "0.12");
  assert.equal(small.fromInput("0,123").value, "1.23");
  assert.equal(small.fromInput("-0001234").value, "-1.23");
  assert.equal(small.fromValue("00012,34").value, "1.34");
  assert.equal(brl.fromInput("123456789012345").value, "123456789012.34");
});

test("large amounts and long fractions remain exact", () => {
  const mask = createMoneyInput({ locale: "en-US", maxIntegerDigits: 16, fractionDigits: 20 });
  const value = "9007199254740993.01000000000000000001";
  const { display } = mask.fromValue(value);
  assert.equal(display, "9,007,199,254,740,993.01000000000000000001");
  assert.equal(mask.fromInput(display).value, value);
});

test("localized negative displays round trip through edits", () => {
  for (const locale of ["ar-EG", "de-DE", "en-IN", "fa-IR", "fr-FR", "sv-SE"]) {
    const mask = createMoneyInput({ locale });
    const value = "-1234567.89";
    assert.equal(mask.fromInput(mask.fromValue(value).display).value, value, locale);
  }
});

test("invalid Intl settings fall back and invalid digit limits fail early", () => {
  const mask = createMoneyInput({ locale: "bad_locale", currency: "XYZ" });
  assert.equal(mask.fromInput("1234").display, "12.34");
  assert.equal(mask.currencySymbol, "XYZ");
  assert.equal(createMoneyInput({ currency: "!" }).currencySymbol, "!");
  for (const fractionDigits of [-1, 21, 1.5, NaN]) {
    assert.throws(() => createMoneyInput({ fractionDigits }), RangeError);
  }
  for (const maxIntegerDigits of [0, Infinity, 1.5]) {
    assert.throws(() => createMoneyInput({ maxIntegerDigits }), RangeError);
  }
});

test("caret follows digits when grouping changes, a separator returns or digits overflow", () => {
  assert.equal(brl.fromInput("1234,56", 1).caret, 1);
  assert.equal(brl.fromInput("1234,56", 1, "deleteContentForward").caret, 2);
  assert.equal(brl.fromInput(".234,56", 0).caret, 0);
  const small = createMoneyInput({ maxIntegerDigits: 1 });
  assert.equal(small.fromInput("12,34", 1).caret, 1);
});
