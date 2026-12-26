import { expect, test } from "@playwright/test";

test("landing page communicates the service without internal operations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "주요 뉴스", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "아침결의 편집 원칙" })).toBeVisible();
  await expect(page.locator(".issue-slot")).toContainText("오전 7시 30분");
  await expect(page.getByText(/API 키/)).toHaveCount(0);
  await expect(page.getByText(/오전 1시/)).toHaveCount(0);
});

test("privacy center exposes data download and complete deletion", async ({ page }) => {
  await page.goto("/preferences/");
  await expect(page.getByRole("button", { name: "내 데이터 받기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "전체 데이터 삭제" })).toBeVisible();
});

test("preference center validates future feature demand without payment", async ({ page }) => {
  await page.route("**/api/reader/events", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ recorded: true }) });
  });
  await page.goto("/preferences/");
  const discovery = page.locator(".preference-block").filter({ hasText: "다음에 생기면 좋을 기능" });
  await expect(discovery).toBeVisible();
  await expect(discovery).toContainText("지금은 계속 무료입니다");
  await discovery.getByRole("checkbox", { name: "내가 고른 주제·키워드" }).click();
  await discovery.getByRole("button", { name: "관심 기능 저장" }).click();
  await expect(discovery.getByRole("status")).toContainText("기록했어요");
});

test("future feature choices stay readable at product viewports", async ({ page }) => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/preferences/");
    await expect(page.locator(".discovery-options")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});

test("complete deletion clears every app-owned device key", async ({ page }) => {
  await page.route("**/api/reader/data", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ deletedPreferences: 1 }) });
  });
  await page.goto("/preferences/");
  await page.evaluate(() => {
    window.localStorage.setItem("achim-gyeol-reader-preferences", "saved");
    window.localStorage.setItem("achim-gyeol-read-42", "[1]");
    window.localStorage.setItem("unrelated-key", "keep");
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "전체 데이터 삭제" }).click();
  await expect(page.getByRole("status")).toContainText("모두 삭제했습니다");
  await expect.poll(() => page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith("achim-gyeol-")))).toEqual([]);
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem("unrelated-key"))).toBe("keep");
});

test("legal pages identify the operator and correction channel", async ({ page }) => {
  await page.goto("/privacy/");
  await expect(page.getByRole("heading", { name: "개인정보처리방침" })).toBeVisible();
  await expect(page.getByText(/GitHub 사용자 boclair98/)).toBeVisible();
  await expect(page.getByRole("link", { name: "아침결 GitHub 문의 창구" })).toHaveAttribute("href", "https://github.com/boclair98/achim-gyeol/issues");
});

test("public trust copy does not expose implementation vendors or models", async ({ page }) => {
  await page.goto("/trust/");
  await expect(page.getByRole("heading", { name: /더 궁금하면 원문까지/ })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/OpenAI|NAVER|GDELT|gpt-/i);
  await expect(page.locator("body")).not.toContainText(/오전 1시|API 키/);
});

test("public pages avoid technical implementation copy", async ({ page }) => {
  const publicPages = ["/", "/briefing/", "/archive/", "/preferences/", "/trust/", "/privacy/", "/terms/"];
  const technicalCopy = /오전 1시|API 키|OpenAI|NAVER API|GDELT|gpt-|PWA|웹푸시|endpoint|UUID|기기 ID|자동화 도구|자동 품질|AI NEWS SUMMARY|서버 포함|JSON/i;
  for (const path of publicPages) {
    await page.goto(path);
    await expect(page.locator("body")).not.toContainText(technicalCopy);
  }
});

test("PWA manifest and service worker assets are deployable", async ({ request }) => {
  await expect((await request.get("/manifest.webmanifest")).status()).toBe(200);
  await expect((await request.get("/sw.js")).status()).toBe(200);
  await expect((await request.get("/mail-icon.svg")).status()).toBe(200);
});

test("browser tab uses the branded mail icon", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /mail-icon\.svg$/);
});

test("news reader shows an available article image and accessible context", async ({ page }) => {
  await page.route("**/api/briefings/today", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: 77,
        briefingDate: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()),
        productionReady: true,
        dateLabel: "8월 17일 월요일",
        lead: "오늘의 중요한 흐름을 쉽게 정리했습니다.",
        readMinutes: 3,
        verifiedCount: 1,
        lastVerifiedAt: "오전 6:40",
        stories: [{
          id: 701,
          category: "경제",
          title: "기준금리 결정이 생활비에 미치는 영향",
          oneLineSummary: "기준금리는 대출과 예금 금리에 영향을 주는 기준입니다.",
          summary: "기준금리 결정이 발표됐습니다.",
          backgroundContext: "한국은행은 물가와 경기 상황을 살펴 기준금리를 정합니다.",
          plainExplanation: "결정 방향에 따라 대출 이자와 예금 금리의 기준이 달라질 수 있습니다.",
          whyItMatters: "대출 이자와 예금 수익에 영향을 줄 수 있습니다.",
          verificationStatus: "VERIFIED",
          qualityScore: 90,
          evidenceAvailable: true,
          claims: [{ statement: "기준금리 결정이 발표됐습니다.", sources: [{ publisher: "한국은행", url: "https://www.bok.or.kr", publishedAt: "2026-08-16T09:00:00+09:00" }] }],
          sources: [{ publisher: "한국은행", url: "https://www.bok.or.kr", publishedAt: "2026-08-16T09:00:00+09:00", primarySource: true }],
          imageUrl: "http://127.0.0.1:4173/og-v2.png",
          imagePublisher: "한국은행",
        }],
      }),
    });
  });
  await page.goto("/briefing/");
  const leadImage = page.getByRole("img", { name: /기준금리 결정이 생활비에 미치는 영향 관련 사진/ });
  await expect(leadImage).toBeVisible();
  await expect(leadImage).toHaveAttribute("loading", "eager");
  await expect(leadImage).toHaveAttribute("decoding", "async");
  const contents = page.getByRole("region", { name: "전체 기사" });
  await expect(contents).toBeVisible();
  await expect(page.locator('[data-list-story]')).toHaveCount(1);
  await contents.getByRole('link', { name: /기준금리 결정이/ }).click();
  await expect(page).toHaveURL(/#news-701$/);
  await expect(page.locator('[data-article-body]')).toHaveText('기준금리 결정이 발표됐습니다.');
  await expect(page.getByRole('heading', { name: '쉽게 풀어 보면' })).toBeVisible();
  await expect(page.getByText('한국은행은 물가와 경기 상황을 살펴 기준금리를 정합니다.')).toBeVisible();
  const fontSize = page.getByRole('group', { name: '글자 크기' });
  await fontSize.getByRole('button', { name: '크게', exact: true }).click();
  await expect(fontSize.getByRole('button', { name: '크게', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/대출 이자와 예금 금리의 기준이 달라질 수 있습니다/).first()).toBeVisible();
  await page.getByRole('link', { name: '기사 목록으로', exact: true }).click();
  await expect(page).toHaveURL(/#mail-contents$/);
  await expect(contents.getByRole('link', { name: /기준금리 결정이/ })).toBeFocused();
});
