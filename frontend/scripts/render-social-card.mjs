import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

// Regenerate only when the public masthead changes. The deployed app serves the
// checked-in static card without a browser, a font CDN, or a call to the news API.
const asset = file => new URL("../public/" + file, import.meta.url);
async function data(file, type) {
  return "data:" + type + ";base64," + (await readFile(asset(file))).toString("base64");
}
const horizon = await data("received-horizon.svg", "image/svg+xml");
const bold = await data("newsletter-prototypes/fonts/SUIT-Bold.woff2", "font/woff2");
const medium = await data("newsletter-prototypes/fonts/SUIT-SemiBold.woff2", "font/woff2");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, offline: true });
  await page.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <title>아침결 공유 미리보기</title>
    <style>
      @font-face { font-family: SUIT; font-weight: 700; src: url("${bold}"); }
      @font-face { font-family: SUIT; font-weight: 600; src: url("${medium}"); }
      body { margin: 0; text-align: center; color: #0b3d2e; background: white; font-family: SUIT, sans-serif; }
      h1 { margin: 100px 0 16px; font-weight: 700; font-size: 140px; letter-spacing: -.04em; line-height: 1.24; }
      p { margin: 0; color: #354d43; font-size: 44px; font-weight: 600; letter-spacing: -.02em; }
      img { position: absolute; left: 0; bottom: 0; }
    </style>
    <h1>아침결</h1>
    <p>아침에 읽는 주요 뉴스</p>
    <img alt="" width="1200" height="240" src="${horizon}">
  </html>`);
  const rendered = await page.evaluate(async () => {
    await document.fonts.ready;
    await document.images[0].decode();
    return Array.from(document.fonts).every(face => face.status === "loaded");
  });
  if (!rendered) throw Error("Missing masthead fonts");
  await page.screenshot({ path: fileURLToPath(asset("og-morning.png")) });
} finally {
  await browser.close();
}
