import { test } from "node:test";
import assert from "node:assert/strict";
import { readerAssets } from "../scripts/prepare-offline.mjs";

test("오프라인 리더는 같은 배포의 스크립트와 스타일만 한 번 저장한다", () => {
  const html = [
    '<link rel="stylesheet" href="/_next/static/chunks/main~1.css">',
    '<link rel="preload" href="/_next/static/chunks/reader.js">',
    '<script src="/_next/static/chunks/reader.js"></script>',
    '<script src="/morning/_next/static/chunks/vendors/base.js"></script>',
    '<link href="/_next/static/media/local.woff2">',
    '<img src="https://images.example/news.jpg">',
    '<script src="https://other.example/_next/static/chunks/another.js"></script>',
    '<link href="/api/reader/preferences">',
    '<script src="/_next/static/chunks/../secret.js"></script>',
    '<script src="/_next/static/chunks/script.js?device=1"></script>',
  ].join("");
  assert.deepEqual(readerAssets(html), [
    "./_next/static/chunks/main~1.css", "./_next/static/chunks/reader.js", "./_next/static/chunks/vendors/base.js",
  ]);
});
