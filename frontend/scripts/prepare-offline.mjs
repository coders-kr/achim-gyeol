import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// A first visit can finish downloading the app before the worker takes control.
// Cache only local scripts and styles the exported reading routes actually use.
export function readerAssets(html) {
  const paths = new Set();
  for (const match of html.matchAll(/(?:href|src)="\/(?:[\w.-]+\/)*(_next\/static\/chunks\/[\w.~/-]+\.(?:css|js))"/g)) {
    if (!match[1].split("/").includes("..")) paths.add("./" + match[1]);
  }
  return [...paths];
}

export async function prepareOffline(dir) {
  const files = new Set();
  const revision = createHash("sha256");
  for (const route of ["", "briefing", "briefing/delivery"]) {
    const html = await readFile(join(dir, route, "index.html"), "utf8");
    revision.update(html);
    const paths = readerAssets(html);
    if (!paths.some(path => path.endsWith(".js")) || !paths.some(path => path.endsWith(".css"))) {
      throw new Error("Missing reader assets for /" + route);
    }
    for (const path of paths) files.add(path);
  }
  const source = await readFile("public/sw.js", "utf8");
  const marker = "const READER_ASSETS = [];";
  if (!source.includes(marker) || !source.includes("achim-gyeol-v14")) throw new Error("Missing offline manifest marker");
  const worker = source.replace(marker, "const READER_ASSETS = " + JSON.stringify([...files].sort()) + ";")
    .replace("achim-gyeol-v14", "achim-gyeol-v14-" + revision.digest("hex").slice(0, 16));
  await writeFile(join(dir, "sw.js"), worker);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await prepareOffline(process.argv[2] || "out");
}
