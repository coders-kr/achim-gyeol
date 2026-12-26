const baseUrl = process.argv[2] ?? process.env.LOAD_TEST_URL ?? "http://127.0.0.1:4173";
const total = Number(process.argv[3] ?? process.env.LOAD_TEST_REQUESTS ?? 100);
const concurrency = Number(process.argv[4] ?? process.env.LOAD_TEST_CONCURRENCY ?? 10);
const maxP95Ms = Number(process.env.LOAD_TEST_MAX_P95_MS ?? 10_000);
const target = URL.canParse(baseUrl) ? new URL(baseUrl) : null;
if (!target || !["http:", "https:"].includes(target.protocol) ||
    target.username || target.password || target.search || target.hash ||
    !Number.isSafeInteger(total) || total < 1 || total > 100 ||
    !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 10 ||
    !Number.isFinite(maxP95Ms) || maxP95Ms <= 0) {
  console.error("홈 주소와 검사 상한을 확인하세요. 요청 1~100건, 동시 실행 1~10개, 양수 지연 기준이 필요합니다.");
  process.exit(2);
}
const durations = [];
let failures = 0;
let next = 0;

async function worker(stop = total) {
  while (true) {
    if (next >= stop) return;
    const index = next++;
    const started = performance.now();
    try {
      const url = new URL(target);
      url.searchParams.set("load", String(index));
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store", redirect: "manual" });
      const body = await response.text();
      if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/html") ||
          !body.includes("<main") || !body.includes("아침결") || !body.includes("주요 뉴스")) failures += 1;
    } catch {
      failures += 1;
    } finally {
      durations.push(performance.now() - started);
    }
  }
}

await worker(1);
if (!failures) await Promise.all(Array.from({ length: concurrency }, () => worker()));
durations.sort((a, b) => a - b);
const p95 = durations[Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)] ?? Infinity;
const completed = durations.length;
const errorRate = failures / completed;
console.log(JSON.stringify({ baseUrl: target.origin, total, completed, concurrency, failures, errorRate, p95Ms: Math.round(p95) }, null, 2));
if (completed !== total || errorRate > 0.01 || p95 > maxP95Ms) process.exit(1);
