import { test, expect, type Page } from "@playwright/test";

const issue = "2026-12-25";
const titles = [
  "성탄절 충청·전라·제주에 눈, 오후부터 기온 하강 전망",
  "노태악 전 선관위원장, 외유성 출장 의혹으로 특검 조사",
  "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의",
];

// Titles and IDs from the public 25 December issue. No publisher calls.
const ids = [4554, 4557, 4559];
const data = {
  briefingDate: issue, coverageDate: "2026-12-24", dateLabel: "12월 25일 금요일",
  productionReady: true, id: 104, coreStoryIds: ids, readMinutes: 0,
  verifiedCount: 2, lastVerifiedAt: "", lead: "",
  stories: titles.map((title, i) => ({
    title, summary: title, id: ids[i], category: ["생활", "사회", "정책"][i],
    verificationStatus: i === 1 ? "DEVELOPING" : "VERIFIED", whyItMatters: "",
    imageUrl: i === 0 ? "https://mois.go.kr/images/og_logo.jpg" : i === 1 ? "https://img.khan.co.kr/spko/company/Khan_CI_180212.jpg" : null,
    sources: [], claims: [],
  })),
};

async function serveIssue(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-27T01:00:00Z"));
  await page.route("**/api/briefings/**", r => r.fulfill({ json: data }));
}

test("weekend home puts the real issue before alerts and links every headline once", async ({ page }) => {
  await serveIssue(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("2026년 12월 25일 금요일");
  await expect(page.locator(".issue-coverage")).toContainText("12월 24일 보도 기준");
  await expect(page.locator(".issue-slot")).toContainText("12월 28일 월요일 오전 7시 30분");
  await expect(page.locator("main")).not.toContainText(/어제|오늘|약 0분|10\+/);
  await expect(page.locator(".front-story h3")).toHaveText(titles);
  for (const h of await page.locator(".front-story h3").all()) await expect(h).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".front-story img")).toHaveCount(0);
  await page.locator(".front-story").nth(2).click();
  await expect(page).toHaveURL(/\/briefing\/\?date=2026-12-25&story=4559#news-4559$/);
  await expect(page).toHaveTitle(/한미 정상회담/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /한미 정상회담/);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", page.url());
  // WebKit can commit a static route head after the article is already visible.
  await page.evaluate(async () => {
    const head = document.head;
    const tags = Array.from(head.querySelectorAll('title, meta[property="og:type"], meta[property="og:title"], meta[property="og:url"], link[rel="canonical"]'));
    for (const tag of tags) tag.remove();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    for (const tag of tags) head.appendChild(tag);
    // Static head markup can survive when the router inserts its own fields.
    document.title = "전체 뉴스 | 아침결";
    head.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
    head.querySelector('meta[property="og:type"]')?.setAttribute("content", "website");
    head.querySelector('meta[property="og:url"]')?.setAttribute("content", "/briefing/");
    head.querySelector('link[rel="canonical"]')?.setAttribute("href", "/briefing/");
    for (const tag of tags) head.prepend(tag.cloneNode(true));
  });
  await expect(page.locator('head title')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /한미 정상회담/);
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:url"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", page.url());
  await expect(page).toHaveTitle(/한미 정상회담/);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", page.url());
  await page.goBack();
  await expect(page.locator(".front-story")).toHaveCount(3);
  await expect(page.locator('head title')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  await expect(page).toHaveTitle(/아침에 읽는 주요 뉴스/);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/$/);
});

for (const path of ["/", "/briefing/", "/briefing/delivery/"]) {
  test("retries the same historical report only after failure on " + path, async ({ page }) => {
    await serveIssue(page);
    const reports: unknown[] = [];
    let finish!: () => void;
    const waiting = new Promise<void>(resolve => { finish = resolve; });
    await page.route("**/api/stories/*/feedback", async route => {
      const request = route.request();
      expect(request.url()).toContain("/api/stories/4559/feedback");
      expect(request.method()).toBe("POST");
      expect(request.headers()["x-achim-device"]).toBeTruthy();
      reports.push(request.postDataJSON());
      if (reports.length === 1) {
        await waiting;
        await route.fulfill({ status: 503, body: "" });
      } else await route.fulfill({ status: 204 });
    });
    await page.goto(path === "/" ? path : path + "?date=" + issue + "#news-4559");
    await page.getByRole("button", { name: "오류 신고", exact: true }).click();
    if (path === "/") await page.getByRole("radio", { name: /한미 정상회담/ }).check();
    const field = page.getByLabel(/문제가 된 문장/);
    const text = "시험 환경에서 접수와 입력 보존을 확인합니다.";
    await field.fill(text);
    const submit = page.getByRole("button", { name: "신고 보내기" });
    await expect(submit).toBeEnabled();
    await submit.evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
    await expect.poll(() => reports.length).toBe(1);
    await expect(page.getByText("오류 신고를 접수했습니다.")).toHaveCount(0);
    finish();
    await expect(page.getByText(/접수를 확인하지/)).toBeVisible();
    await expect(field).toHaveValue(text);
    await page.getByRole("button", { name: "다시 시도", exact: true }).click();
    await expect(page.getByText("오류 신고를 접수했습니다.")).toBeVisible();
    expect(reports).toEqual(Array(2).fill({ type: "INCORRECT", detail: text }));
  });
}

test("unavailable and empty responses expose recovery without demo stories", async ({ page }) => {
  let attempt = 0;
  await page.route("**/api/briefings/today", r => {
    attempt++;
    if (attempt === 1) return r.fulfill({ status: 503, body: "" });
    return r.fulfill({ json: attempt === 2 ? { ...data, stories: [] } : data });
  });
  await page.goto("/");
  await expect(page.locator("#archive").getByRole("alert")).toContainText("뉴스를 불러오지 못했어요.");
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByText("아직 읽을 수 있는 기사가 없어요.")).toBeVisible();
  await expect(page.locator(".front-story")).toHaveCount(0);
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.locator(".front-story")).toHaveCount(3);
});
