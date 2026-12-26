import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Only the nginx image uses SSI. The ordinary export remains valid HTML on
// object stores, in previews and for consumers without server-side includes.
export function withArticleHead(html, reader) {
  const split = html.indexOf("</head>");
  if (split < 0 || !["briefing", "delivery"].includes(reader)) throw Error("Expected an exported reader");
  const head = html.slice(0, split);
  if (head.includes("<!--#")) throw Error("Reader already prepared");
  const meta = /<title>[^<]*<\/title>|<meta (?:name="(?:description|twitter:title|twitter:description)"|property="og:(?:type|title|description|url)")\s[^>]*>|<link rel="canonical"\s[^>]*>/g;
  const tags = head.match(meta) ?? [];
  if (tags.filter(t => t.startsWith("<title>")).length !== 1 || !tags.some(t => t.includes('property="og:title"'))) {
    throw Error("Reader metadata missing during export");
  }
  const original = tags.join("");
  const replacement =
    '<!--# block name="original" -->' + original + '<!--# endblock -->' +
    '<!--# if expr="$article_preview" -->' +
    '<!--# include virtual="$article_preview&reader=' + reader + '" stub="original" -->' +
    '<!--# else -->' + original + '<!--# endif -->';
  return head.replace(meta, "") + replacement + html.slice(split);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? "out";
  for (const reader of ["briefing", "delivery"]) {
    const file = join(root, "briefing", reader === "delivery" ? "delivery" : "", "index.html");
    await writeFile(file, withArticleHead(await readFile(file, "utf8"), reader));
  }
}
