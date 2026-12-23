# @josecfreitas/money

A framework-independent money input mask. Type `1`, `2`, `3` to enter `0,01`, `0,12`, `1,23` in Brazilian reais. Store the result as the decimal string `"1.23"`. No runtime dependencies, components or CSS.

```sh
npm install @josecfreitas/money
```

## Use the logic anywhere

```js
import { createMoneyInput } from "@josecfreitas/money";

const money = createMoneyInput({ locale: "pt-BR", currency: "BRL" });

money.fromValue("42");        // { value: "42.00", display: "42,00" }
money.fromInput("42");        // { value: "0.42", display: "0,42", caret: 4 }
money.fromInput("1.234,56");  // { value: "1234.56", display: "1.234,56", caret: 8 }
money.toggleSign("0.42");     // { value: "-0.42", display: "-0,42" }
money.currencySymbol;         // "R$"
```

Create one mask per configuration and reuse it. The mask holds no field state.

- Call `fromValue(value)` for initial values and programmatic updates in major units. The last comma or dot marks the decimal point. Extra decimal places are truncated.
- Call `fromInput(text, caret?, inputType?)` with the **entire field after an edit**. Typing and pasting both use a stream of digits, so pasting `12,3` yields `"1.23"`. For mid-field edits, pass the selection start and native input type, then restore the returned caret after rendering `display`.
- Call `toggleSign(value)` with the stored decimal string when the user presses minus. Zero stays unsigned. Clearing the input returns zero.

Use `value` for storage and `display` for rendering. The mask ignores unrelated characters and truncates overflow. Validate amounts against your business rules separately.

## Use a controlled React input

React 18.2 and 19 are supported as optional peers. Import the hook from the React entry point in an app that already uses React.

```tsx
"use client";

import { useState } from "react";
import { useMoneyInput } from "@josecfreitas/money/react";

export function AmountField() {
  const [value, setValue] = useState("0.00");
  const { inputProps, currencySymbol } = useMoneyInput({
    value,
    onValueChange: setValue,
    currency: "BRL",
    locale: "pt-BR",
  });

  return (
    <label>
      Amount in reais
      <span aria-hidden="true">{currencySymbol}</span>
      <input {...inputProps} />
      <input type="hidden" name="amount" value={value} />
    </label>
  );
}
```

Spread `inputProps` onto one text input or a component that forwards native input props. Keep the exact decimal string in state and update it synchronously in `onValueChange`. The visible input contains localized text. The optional hidden field above submits the decimal string.

The hook handles typing, pasting, minus, and caret restoration. It selects the amount on focus unless you set `selectOnFocus: false`. Pass `onFocus`, `onBlur`, and `onKeyDown` to the hook so your handlers run alongside the mask. Calling `preventDefault()` in `onKeyDown` skips the built-in minus action. Add your own `ref`, `id`, styling and ARIA attributes directly to the input.

The hook also reports normalized incoming values. For example, loading `"42"` calls `onValueChange("42.00")`. Use `readOnly` or `disabled` to suppress changes. Omitting `onValueChange` makes the input read-only. With no explicit locale the initial server and client renders use `pt-BR`, then the hook reads the document or browser language.

## Bind a plain HTML input

```html
<label>Amount in reais <input id="amount" type="text" inputmode="decimal" autocomplete="off"></label>
```

```js
import { bindMoneyInput } from "@josecfreitas/money/dom";

const field = bindMoneyInput(document.querySelector("#amount"), {
  locale: "pt-BR",
  value: "12.50",
  onValueChange(value) {
    console.log(value);
  },
});

// Read field.value when submitting the form.
// Call field.setValue("42") to replace the amount.
// Call field.destroy() when removing the input.
```

The binding selects the text on focus, handles minus and restores the caret after formatting. It starts from the input's value unless you supply `value`. Only user edits that change the amount trigger `onValueChange`. Native form submission sends the localized text. Use `field.value` when you need the decimal string.

## Options

| Option | Default | Behavior |
| --- | --- | --- |
| `locale` | `"pt-BR"` | Separators and grouping. The DOM binding defaults to the document language, then the browser language. |
| `currency` | `"BRL"` | Sets the separate `currencySymbol`. |
| `fractionDigits` | `2` | Fixed decimal places from 0 to 20. Set this explicitly for currencies with other precisions. |
| `maxIntegerDigits` | `12` | Maximum whole digits. Leading zeros do not count. |

The package ships ES modules and TypeScript declarations. It uses ASCII digits, `Intl.NumberFormat` and `BigInt` to preserve precision. The root import works without a DOM.

## Development

```sh
npm ci
npm test
npx playwright install chromium firefox webkit
npm run test:package
```

The package check installs the tarball in a clean project without React, then tests React 18 and 19 with their matching types. It checks server rendering, hydration, and keyboard input in Chromium, Firefox and WebKit. The test installs the React fixtures from npm.

## License

[MIT](LICENSE)
