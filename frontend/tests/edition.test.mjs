import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pageMetadata, socialCard } from "../lib/page-metadata.ts";
import {
  coreStories, coverageDate, formatIssueDate, issueDateInKorea, issueNotice,
  nextAlert, nextAlertLabel, storyHref,
} from "../lib/edition.ts";

test("공유 카드는 현재 제호의 실제 PNG를 사용하고 각 화면의 제목과 주소를 보존한다", async () => {
  const png = await readFile(new URL("../public/og-morning.png", import.meta.url));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), socialCard.width);
  assert.equal(png.readUInt32BE(20), socialCard.height);
  assert.match(socialCard.url, /\/og-morning\.png$/);
  for (const [title, route] of [["지난 뉴스", "/archive/"], ["전체 뉴스", "/briefing/"], ["받은 뉴스", "/briefing/delivery/"]]) {
    const metadata = pageMetadata(title, "아침결", route);
    assert.equal(metadata.openGraph.title, title + " | 아침결");
    assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
    assert.ok(new URL(metadata.alternates.canonical).pathname.endsWith(route));
    assert.deepEqual(metadata.openGraph.images, [socialCard]);
    assert.deepEqual(metadata.twitter.images, [socialCard]);
  }
});

test("발행과 보도는 한국의 달력 날짜이며 브라우저 시간대와 무관하다", () => {
  assert.equal(issueDateInKorea(new Date("2026-12-24T15:00:00Z")), "2026-12-25");
  assert.equal(formatIssueDate("2026-12-25"), "2026년 12월 25일 금요일");
  assert.equal(coverageDate("2027-01-01"), "2026-12-31");
  assert.equal(coverageDate("2024-03-01"), "2024-02-29");
});

test("주말과 월요일 발행 지연에는 직전 발행본의 시점을 바꾸지 않는다", () => {
  const last = "2026-12-25";
  const weekend = new Date("2026-12-26T15:10:00Z");
  const before = new Date("2026-12-27T22:29:59Z");
  const due = new Date("2026-12-27T22:30:00Z");
  assert.match(issueNotice(last, weekend), /주말/);
  assert.match(issueNotice(last, before), /발행 전/);
  assert.match(issueNotice(last, due), /늦어/);
  assert.equal(issueNotice("2026-12-28", due), "");
  for (const when of [weekend, before, due]) assert.doesNotMatch(issueNotice(last, when), /오늘|어제|지금/);
  assert.equal(nextAlertLabel(weekend), "12월 28일 월요일 오전 7시 30분");
  assert.equal(nextAlert(before).toISOString(), due.toISOString());
  assert.equal(nextAlert(due).toISOString(), "2026-12-28T22:30:00.000Z");
  assert.equal(nextAlert(new Date("2026-12-24T22:30Z")).toISOString(), due.toISOString());
  assert.match(nextAlertLabel(new Date("2026-12-31T01:00Z")), /^2027년 1월 1일/);
});

test("서버 편집 순서가 우선이며 빈 선정 결과에 기사를 덧붙이지 않는다", () => {
  const stories = [1,2,3,4].map(id => ({ id, title: "시험용 제목 " + id, verificationStatus: "VERIFIED" }));
  assert.deepEqual(coreStories({ stories, coreStoryIds: [3,3,1,9,4,2] }).map(s => s.id), [3,1,4]);
  assert.deepEqual(coreStories({ stories, coreStoryIds: [] }), []);
  assert.deepEqual(coreStories({ stories: [{ ...stories[0], verificationStatus: "DEVELOPING" }, ...stories.slice(1)] }).map(s => s.id), [2,3,4]);
});

test("두 화면 모두 발행일과 공유 미리보기의 ID가 과거 해시와 일치한다", () => {
  for (const mode of ["briefing", "delivery"]) {
    const url = new URL(storyHref("2026-12-25",4559,mode), "https://example.org");
    assert.equal(url.pathname, mode === "delivery" ? "/briefing/delivery/" : "/briefing/");
    assert.equal(url.searchParams.get("date"), "2026-12-25");
    assert.equal(url.searchParams.get("story"), "4559");
    assert.equal(url.hash, "#news-4559");
  }
});

test("공유 제목은 공개 HTTP/1.1 요청으로 받고 426 응답도 원래 제목으로 복구한다", async () => {
  const config = await readFile(new URL("../nginx.conf.template", import.meta.url), "utf8");
  const block = config.match(/location\s*=\s*\/_article-preview\s*\{([\s\S]*?)\n\s*\}/)?.[1];
  assert.ok(block);
  assert.match(block, /proxy_http_version\s+1\.1\s*;/);
  assert.match(block, /proxy_pass_request_headers\s+off\s*;/);
  assert.match(block, /proxy_intercept_errors\s+on\s*;/);
  assert.match(block, /error_page\s+[^;]*\b426\b[^;]*=\s*@unavailable_head\s*;/);
  assert.match(config, /location\s+@unavailable_head\s*\{\s*return\s+204\s*;/);
});
