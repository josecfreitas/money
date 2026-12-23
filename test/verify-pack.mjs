import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";

const consumer = mkdtempSync(join(tmpdir(), "money-consumer-"));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: consumer, stdio: "inherit" });

async function checkBrowser(engine, dist) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error));
    await page.route("http://money.test/**", route => {
      const path = new URL(route.request().url()).pathname;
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
    const input = page.getByLabel("Amount");
    const value = () => page.evaluate(() => window.field.value);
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
    assert.equal(await input.inputValue(), "9,01");
    assert.equal(await page.evaluate(() => window.changes.at(-1)), "0.00");
    await input.evaluate(node => { node.readOnly = true; });
    await input.press("-");
    assert.equal(await value(), "9.01");
    await input.evaluate(node => { node.readOnly = false; });
    await page.evaluate(() => window.field.destroy());
    await input.fill("free text");
    assert.equal(await input.inputValue(), "free text");
    assert.equal(await value(), "9.01");
    assert.deepEqual(errors, []);
    console.log(engine.name(), browser.version(), "passed");
  } finally {
    await browser.close();
  }
}

try {
  const out = resolve("dist-pack");
  mkdirSync(out, { recursive: true });
  const [pack] = JSON.parse(execFileSync("npm", ["pack", "--json", "--pack-destination", out], { encoding: "utf8" }));
  assert.deepEqual(pack.files.map(file => file.path).sort(), [
    "LICENSE", "README.md", "dist/dom.d.ts", "dist/dom.js", "dist/index.d.ts", "dist/index.js", "package.json",
  ]);
  writeFileSync(join(consumer, "package.json"), '{"private":true,"type":"module"}');
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", join(out, pack.filename)]);
  const pkg = join(consumer, "node_modules/@josecfreitas/money");
  const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  assert.equal(manifest.license, "MIT");
  assert.equal(manifest.publishConfig.access, "public");
  assert.equal(manifest.dependencies, undefined);
  assert.equal(manifest.peerDependencies, undefined);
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
  for (const engine of [chromium, firefox, webkit]) {
    await checkBrowser(engine, join(pkg, "dist"));
  }
  console.log(pack.filename, pack.integrity);
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
