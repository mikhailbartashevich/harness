import { strict as assert } from "node:assert";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { root } from "./common.ts";
import { compare, target } from "./visual.ts";

const folder = join(root, "artifacts/calibration");
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({
  chromiumSandbox: true,
  channel: process.env.STORYBOOK_BROWSER,
});
try {
  const context = await browser.newContext({
    viewport: { width: 480, height: 550 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.setContent(target);
  assert.equal(await compare(page, folder), 0);
  await page.addStyleTag({ content: "div {transform:translateX(1px)}" });
  const pixels = await compare(page, folder);
  assert(pixels > 0, "A one-pixel shift must fail the visual comparison");
  console.log("Detected a one-pixel shift.", pixels, "changed pixels.");
} finally {
  await browser.close();
}
