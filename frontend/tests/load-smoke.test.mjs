import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/load-smoke.mjs", import.meta.url));

test("smoke sends no invalid batch and rejects a 200 error page before concurrency starts", async t => {
  let requests = 0;
  let page = "<html><main>Error</main></html>";
  const server = createServer((_, response) => {
    requests++;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(page);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const target = "http://127.0.0.1:" + server.address().port;
  function run(workers) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [script, target, "4", workers], { windowsHide: true, stdio: "ignore" });
      child.once("error", reject);
      child.once("exit", resolve);
    });
  }
  assert.equal(await run("0"), 2);
  assert.equal(requests, 0);
  assert.equal(await run("2"), 1);
  assert.equal(requests, 1);
  page = '<html lang="ko"><title>아침결</title><main id="archive">주요 뉴스</main></html>';
  assert.equal(await run("2"), 0);
  assert.equal(requests, 5);
});
