import { expect, test } from "@playwright/test";

// Public December 25 issue. Story 4559 is deliberately absent from the five-title preview.
const edition = {
  briefingDate: "2026-12-25", dateLabel: "12월 25일 금요일",
  lead: "12월 24일 보도 중 4개 분야의 주요 뉴스 6건을 골랐습니다. 확인할 점: 추가 확인 중인 기사 4건.",
  storyCount: 6, readMinutes: 8, verifiedCount: 2, categories: ["생활", "국제", "금융", "정책"],
  headlines: [
    "성탄절 충청·전라·제주에 눈, 오후부터 기온 하강 전망",
    "러시아·우크라이나, 48시간 성탄 휴전 돌입",
    "12월 소비자심리지수 102.0…8개월 만에 최저",
    "노태악 전 선관위원장, 외유성 출장 의혹으로 특검 조사",
    "국회, 기촉법 처리 뒤 일몰법 8건 처리 못 해",
  ],
  headlineIds: [4554, 4555, 4556, 4557, 4558],
};
const sixth = { id: 4559, briefingDate: edition.briefingDate, title: "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의", category: "국제" };

test("December 25 summit search bypasses the five previews and restores the exact result", async ({ page }) => {
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/briefings") return route.fulfill({ json: [edition] });
    if (url.pathname === "/api/briefings/search") {
      const query = url.searchParams;
      const match = query.get("q") === "한미 정상회담" && query.get("date") === edition.briefingDate && query.get("category") === "국제";
      // Production uses non-null JSON inclusion and omits a final cursor.
      return route.fulfill({ json: { items: match ? [sixth] : [] } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto("/archive/");
  await expect(page.locator("[data-edition] h2")).toHaveText(edition.headlines[0]);
  await expect(page.locator("#archive-results")).not.toContainText("한미 정상회담");
  await page.getByRole("button", { name: "12월 25일 저장", exact: true }).click();
  const saved = page.getByRole("button", { name: "저장함" });
  await saved.click();
  const dates = page.getByRole("combobox", { name: "발행일", exact: true });
  await expect(dates.getByRole("option", { name: edition.briefingDate })).toHaveCount(1);
  await dates.selectOption(edition.briefingDate);
  const category = page.getByRole("combobox", { name: "분야" });
  await category.selectOption("국제");
  const query = page.getByRole("searchbox");
  await query.fill("한미 정상회담");
  const hit = page.getByRole("link", { name: sixth.title });
  await expect(page.locator("#archive-results article")).toHaveCount(1);
  await expect(hit).toHaveAttribute("href", /2026-12-25.*4559/);
  await hit.focus();
  const y = await hit.evaluate(node => node.getBoundingClientRect().top);
  await hit.press("Enter");
  await expect(page).toHaveURL(/briefing.*2026-12-25.*4559/);
  await page.goBack();
  await expect(hit).toBeFocused();
  await expect(query).toHaveValue("한미 정상회담");
  await expect(category).toHaveValue("국제");
  await expect(saved).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("발행일", { exact: true })).toHaveValue(edition.briefingDate);
  await expect.poll(() => hit.evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(y, 0);
});

test("a failed additional page retains the query, the current results and the cursor for retry", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/briefings") return route.fulfill({ json: [edition] });
    if (url.pathname !== "/api/briefings/search") return route.fulfill({ status: 404 });
    const params = url.searchParams;
    expect(params.get("category")).toBe("국제");
    if (!params.has("cursor")) return route.fulfill({ json: { items: [sixth], nextCursor: "next" } });
    expect(params.get("cursor")).toBe("next");
    if (++attempts === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { items: [{ ...sixth, id: 4555, title: edition.headlines[1] }], nextCursor: null } });
  });
  await page.goto("/archive/");
  await page.getByRole("combobox", { name: "분야" }).selectOption("국제");
  await page.getByRole("button", { name: "검색 결과 더 보기" }).click();
  await expect(page.locator("#archive-results").getByRole("alert")).toContainText("이전 발행분을 불러오지 못했어요");
  await expect(page.getByRole("link", { name: sixth.title })).toBeVisible();
  await page.getByRole("button", { name: "이전 발행분 다시 시도" }).click();
  await expect(page.locator("#archive-results h2")).toHaveCount(2);
  await expect(page.getByRole("combobox", { name: "분야" })).toHaveValue("국제");
  await expect(page.locator("#archive-row-4555")).toBeFocused();
  expect(attempts).toBe(2);
});

test("past issues use the exclusive day cursor and keep rows through an invalid next page", async ({ page }) => {
  let attempts = 0;
  const pages = Array.from({ length: 31 }, (_, index) => {
    const day = 31 - index;
    return {
      briefingDate: "2024-01-" + String(day).padStart(2, "0"),
      dateLabel: "1월 " + day + "일",
      headlines: ["페이지 경계 테스트"],
      categories: ["사회"], lead: "페이지 조회 테스트", storyCount: 1, verifiedCount: 1, readMinutes: 1,
    };
  });
  await page.route("**/api/briefings*", route => {
    const params = new URL(route.request().url()).searchParams;
    if (!params.has("beforeDate")) return route.fulfill({ json: pages.slice(0, 30) });
    expect(params.get("beforeDate")).toBe("2024-01-02");
    return route.fulfill({ json: [pages[++attempts === 1 ? 29 : 30]] });
  });
  await page.goto("/archive/");
  await expect(page.locator("[data-edition]")).toHaveCount(30);
  await page.getByRole("button", { name: "이전 발행분 더 보기" }).click();
  await expect(page.locator("#archive-results").getByRole("alert")).toContainText("이전 발행분을 불러오지 못했어요");
  await expect(page.locator("[data-edition]")).toHaveCount(30);
  await page.getByRole("button", { name: "이전 발행분 다시 시도" }).click();
  await expect(page.locator("[data-edition]")).toHaveCount(31);
  await expect(page.locator("#archive-row-2024-01-01")).toBeFocused();
  await expect(page.getByRole("button", { name: "이전 발행분 더 보기" })).toHaveCount(0);
});

test("a saved day beyond the first page can be opened without paging through unrelated stories", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("achim-gyeol-saved-editions",
    JSON.stringify(["2026-12-25", "2026-12-25", "2026-02-31", "2026-12-24"])));
  const requests: string[] = [];
  await page.route("**/api/briefings**", route => {
    const url = new URL(route.request().url());
    requests.push(url.pathname + url.search);
    if (url.pathname === "/api/briefings/search") {
      return route.fulfill({ json: { items: url.searchParams.get("date") === edition.briefingDate ? [sixth] : [] } });
    }
    const pages = Array.from({ length: 30 }, (_, i) => ({
      ...edition, briefingDate: "2027-01-" + String(31 - i).padStart(2, "0"),
      dateLabel: "1월 " + (31 - i) + "일", headlines: ["페이지 경계 테스트"], headlineIds: [],
    }));
    return route.fulfill({ json: pages });
  });
  await page.goto("/archive/");
  await expect(page.locator("[data-edition]")).toHaveCount(30);
  await page.getByRole("button", { name: "저장함" }).click();
  const dates = page.getByRole("combobox", { name: "발행일" });
  await expect(dates.locator("option")).toHaveText(["저장한 날짜", "2026-12-25", "2026-12-24"]);
  await dates.selectOption(edition.briefingDate);
  await expect(page.getByRole("link", { name: sixth.title })).toHaveAttribute("href", /2026-12-25.*4559/);
  expect(requests).toHaveLength(2);
  expect(requests.join(" ")).not.toContain("2026-12-24");
  await page.getByRole("button", { name: "12월 25일 저장 해제" }).click();
  await expect(dates).toHaveValue("");
  await expect(dates.locator("option")).toHaveText(["저장한 날짜", "2026-12-24"]);
});
