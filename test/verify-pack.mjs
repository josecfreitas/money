import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildSync } from "esbuild";
import { chromium, firefox, webkit } from "playwright";

const consumer = mkdtempSync(join(tmpdir(), "money-consumer-"));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: consumer, stdio: "inherit" });

function reactFixture(version, types, domTypes) {
  run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund",
    `react@${version}`, `react-dom@${version}`, `@types/react@${types}`, `@types/react-dom@${domTypes}`]);
  copyFileSync("test/react-consumer.tsx", join(consumer, "app.tsx"));
  run(process.execPath, [resolve("node_modules/typescript/bin/tsc"), "--strict", "--module", "NodeNext",
    "--target", "ES2020", "--jsx", "react-jsx", "app.tsx"]);
  const markup = execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { app } from "./app.js";
    import { renderToString } from "react-dom/server";
    process.stdout.write(renderToString(app));
  `], { cwd: consumer, encoding: "utf8" });
  assert.match(markup, /value="42,00"/);
  const script = buildSync({
    stdin: { resolveDir: consumer, contents: `
      import { app } from "./app.js";
      import { hydrateRoot } from "react-dom/client";
      window.changes = [];
      window.events = [];
      hydrateRoot(document.getElementById("root"), app);
    ` },
    bundle: true, write: false,
  }).outputFiles[0].text;
  return { version, markup, script };
}

async function checkBrowser(engine, dist, react) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error));
    page.on("console", message => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.route("http://money.test/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (react) {
        if (path === "/app.js") return route.fulfill({ contentType: "text/javascript", body: react.script });
        return route.fulfill({ contentType: "text/html", body:
          `<html lang="pt-BR"><div id="root">${react.markup}</div><script src="/app.js"></script></html>` });
      }
      if (path === "/index.js" || path === "/dom.js") {
        return route.fulfill({ path: join(dist, path), contentType: "text/javascript" });
      }
      return route.fulfill({ contentType: "text/html", body: `
        <html lang="pt-BR"><label>Amount <input type="text" value="42"></label>
        <script type="module">
          import { bindMoneyInput } from "/dom.js";
          window.changes = [];
          window.field = bindMoneyInput(document.querySelector("input"), {
            onValueChange: value => changes.push(value)
          });
        </script></html>` });
    });
    await page.goto("http://money.test/");
    await page.waitForFunction(() => window.field !== undefined);
    const input = page.getByLabel("Amount");
    const value = () => react ? page.locator("output").textContent() : page.evaluate(() => window.field.value);
    assert.equal(await input.inputValue(), "42,00");
    await input.click();
    await page.waitForFunction(() => document.querySelector("input").selectionEnd === 5 &&
      document.querySelector("input").selectionStart === 0);
    await input.pressSequentially("123456");
    assert.equal(await input.inputValue(), "1.234,56");
    assert.deepEqual(await page.evaluate(() => window.changes),
      ["0.01", "0.12", "1.23", "12.34", "123.45", "1234.56"]);
    await input.press("-");
    assert.equal(await input.inputValue(), "-1.234,56");
    await input.press("-");
    await input.press("Backspace");
    assert.equal(await value(), "123.45");
    await input.selectText();
    await page.keyboard.insertText("R$ 1.234,56");
    assert.equal(await value(), "1234.56");
    await input.press("Home");
    await input.press("ArrowRight");
    await input.press("Backspace");
    assert.equal(await value(), "234.56");
    assert.equal(await input.evaluate(node => node.selectionStart), 0);
    await input.press("Delete");
    assert.equal(await value(), "34.56");
    await input.press("1");
    assert.equal(await value(), "134.56");
    await input.press("ArrowRight");
    await input.press("ArrowRight");
    await input.press("Delete");
    assert.equal(await input.evaluate(node => node.selectionStart), 4);
    await input.press("Delete");
    assert.equal(await value(), "13.46");
    await input.selectText();
    await input.press("Backspace");
    await input.press("4");
    assert.equal(await value(), "0.04");
    await input.fill("");
    await input.press("-");
    assert.equal(await input.inputValue(), "0,00");
    await page.evaluate(() => window.field.setValue("9.01"));
    await page.waitForFunction(() => document.querySelector("input").value === "9,01");
    assert.equal(await page.evaluate(() => window.changes.at(-1)), "0.00");
    if (react) {
      assert.equal(await page.locator("span").textContent(), "R$");
      await input.blur();
      assert.deepEqual(await page.evaluate(() => window.events), ["focus", "blur"]);
      await page.evaluate(() => window.field.setLocked(true));
      await page.waitForFunction(() => document.querySelector("input").readOnly);
      await input.press("-");
      assert.equal(await value(), "9.01");
      await page.evaluate(() => {
        window.field.setLocked(false);
        window.field.setLocale("en-US");
        window.field.setValue("1234.5");
      });
      await page.waitForFunction(() => window.field.value === "1234.50");
      assert.equal(await input.inputValue(), "1,234.50");
      assert.equal(await page.evaluate(() => window.changes.filter(x => x === "1234.50").length), 1);
      await input.evaluate(node => {
        node.setSelectionRange(2, 4);
        node.dispatchEvent(new KeyboardEvent("keydown", { key: "-", shiftKey: true, bubbles: true }));
      });
      assert.equal(await value(), "1234.50");
      await input.press("-");
      assert.equal(await value(), "-1234.50");
      assert.deepEqual(await input.evaluate(node => [node.selectionStart, node.selectionEnd]), [3, 5]);
    } else {
      await input.evaluate(node => { node.readOnly = true; });
      await input.press("-");
      assert.equal(await value(), "9.01");
      await input.evaluate(node => { node.readOnly = false; });
      await page.evaluate(() => window.field.destroy());
      await input.fill("free text");
      assert.equal(await input.inputValue(), "free text");
      assert.equal(await value(), "9.01");
    }
    assert.deepEqual(errors, []);
    console.log(react ? "React " + react.version : "DOM", engine.name(), browser.version(), "passed");
  } finally {
    await browser.close();
  }
}

try {
  const out = resolve("dist-pack");
  mkdirSync(out, { recursive: true });
  const [pack] = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", out], { encoding: "utf8" }));
  assert.deepEqual(pack.files.map(file => file.path).sort(), [
    "LICENSE", "README.md", "dist/dom.d.ts", "dist/dom.js", "dist/index.d.ts", "dist/index.js",
    "dist/react.d.ts", "dist/react.js", "package.json",
  ]);
  writeFileSync(join(consumer, "package.json"), '{"private":true,"type":"module"}');
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", join(out, pack.filename)]);
  const pkg = join(consumer, "node_modules/@josecfreitas/money");
  const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  assert.equal(manifest.license, "MIT");
  assert.equal(manifest.publishConfig.access, "public");
  assert.equal(manifest.dependencies, undefined);
  assert.equal(manifest.peerDependenciesMeta.react.optional, true);
  assert.equal(existsSync(join(consumer, "node_modules/react")), false);
  assert.match(readFileSync(join(pkg, "dist/react.js"), "utf8"), /^"use client"/);
  writeFileSync(join(consumer, "check.ts"), `
    import { createMoneyInput, type MoneyAmount } from "@josecfreitas/money";
    const amount: MoneyAmount = createMoneyInput().fromInput("42");
    if (amount.value !== "0.42") throw Error(amount.value);
  `);
  run(process.execPath, [resolve("node_modules/typescript/bin/tsc"), "--strict", "--module", "NodeNext",
    "--target", "ES2020", "--lib", "ES2020", "check.ts"]);
  run(process.execPath, ["check.js"]);
  writeFileSync(join(consumer, "browser.ts"), `
    import { bindMoneyInput } from "@josecfreitas/money/dom";
    const field = bindMoneyInput(document.querySelector<HTMLInputElement>("#amount")!, {
      value: "1.23", onValueChange: value => console.log(value)
    });
    field.setValue(field.value);
    field.destroy();
  `);
  run(process.execPath, [resolve("node_modules/typescript/bin/tsc"), "--strict", "--noEmit",
    "--module", "NodeNext", "--target", "ES2020", "browser.ts"]);
  const engines = [chromium, firefox, webkit];
  const dist = join(pkg, "dist");
  for (const engine of engines) await checkBrowser(engine, dist);
  for (const versions of [["18.2.0", "18.3.33", "18.3.7"], ["19.2.4", "19.2.14", "19.2.3"]]) {
    const react = reactFixture(...versions);
    for (const engine of engines) await checkBrowser(engine, dist, react);
  }
  console.log(pack.filename, pack.integrity);
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
