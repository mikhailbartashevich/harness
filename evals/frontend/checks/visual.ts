import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import type { Page } from "playwright";

// This reference has no React or design-system imports.
export const target = `<style>body{margin:0}div{display:inline-flex;padding:4px;gap:4px;background:#edf1f7;border-radius:12px}button{border:none;border-radius:8px;height:32px;padding:0 16px;font:600 14px/20px Arial;color:#26354c;background:transparent}button:first-child{color:white;background:#284cc4}button:disabled{color:#94a3b8}</style><div><button>List</button><button disabled>Board</button><button>Grid</button></div>`;
export async function compare(page: Page, dir: string) {
  const clip = { x: 0, y: 0, width: 300, height: 60 };
  const actual = await page.screenshot({ clip, animations: "disabled" });
  const reference = await page.context().newPage();
  await reference.setContent(target);
  const expected = await reference.screenshot({ clip });
  await reference.close();
  const diff = new PNG(clip);
  const pixels = pixelmatch(
    PNG.sync.read(expected).data,
    PNG.sync.read(actual).data,
    diff.data,
    clip.width,
    clip.height,
    { threshold: 0, includeAA: true },
  );
  for (const [name, image] of Object.entries({ actual, expected, diff: PNG.sync.write(diff) }))
    writeFileSync(join(dir, name + ".png"), image);
  return pixels;
}
