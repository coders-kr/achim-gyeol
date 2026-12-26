import { test, expect } from "@playwright/test";

const date = "2026-12-25";
const routes = ["/briefing/", "/briefing/delivery/"];
const categories = ["생활", "국제", "금융", "정책", "정책", "국제"];
// Regression metadata from the public issue. Other text is a test-only
// fixture so the reader can be checked without contacting any newsroom.
const titles = [
  "성탄절 충청·전라·제주에 눈, 오후부터 기온 하강 전망",
  "러시아·우크라이나, 48시간 성탄 휴전 돌입",
  "12월 소비자심리지수 102.0…8개월 만에 최저",
  "노태악 전 선관위원장, 외유성 출장 의혹으로 특검 조사",
  "국회, 기촉법 처리 뒤 일몰법 8건 처리 못 해",
  "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의",
];
const direct = { publisher: "시험 원문", url: "https://direct.example/news", publishedAt: "2026-12-24T05:10:00Z" };
const related = { publisher: "시험 보도", url: "https://related.example/news", publishedAt: "2026-12-24T04:10:00Z" };
const example = {
  id: 25, productionReady: true, dateLabel: "12월 25일 금요일", briefingDate: date, coverageDate: "2026-12-24",
  coreStoryIds: [4554, 4557, 4559],
  stories: titles.map((title, i) => ({
    id: 4554 + i, title, category: categories[i],
    summary: "검증용 첫 문장입니다. 두 번째 문단에는 추가 정보가 있습니다.",
    claims: [{ statement: "검증용 첫 문장입니다.", sources: [direct] }],
    backgroundContext: "별도의 배경 설명입니다.", sources: i === 5 ? [direct, related] : [direct],
    verificationStatus: "VERIFIED", imageUrl: i === 0 ? "https://mois.go.kr/images/og_logo.jpg" :
      i === 2 ? "https://img.khan.co.kr/spko/company/Khan_CI_180212.jpg" : undefined,
  })),
};

for (const route of routes) {
  const delivery = route.includes("delivery");
  const prefix = delivery ? "#received-story-" : "#list-story-";
  const rows = delivery ? "[data-received-story]" : "[data-list-story]";
  const label = delivery ? "뉴스 목록" : "기사 목록";
  test(route + " 핵심 중복 없이 관심 분야를 우선하고 여섯 번째 기사를 찾은 뒤 같은 위치로 돌아온다", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/briefings/**", request => {
      calls++;
      return request.fulfill({ json: example });
    });
    await page.addInitScript(() => {
      localStorage.setItem("achim-gyeol-reader-preferences", JSON.stringify({ categories: ["금융"], digestSize: "standard" }));
    });
    await page.goto(route);
    const links = page.locator(rows);
    await expect(links).toHaveCount(6);
    expect(await links.evaluateAll(elements => elements.map(e => e.id.split("-").pop())))
      .toEqual(["4554", "4557", "4559", "4556", "4555", "4558"]);
    await expect(links.locator("img")).toHaveCount(0);
    await expect(page.locator("[data-core=true]")).toHaveCount(3);
    await page.getByRole("combobox", { name: "기사 정렬" }).selectOption("sources");
    await expect(links.first()).toContainText("한미 정상회담");
    if (delivery) await page.getByRole("combobox", { name: "뉴스 분야" }).selectOption("국제");
    else await page.getByRole("button", { name: "국제", exact: true }).click();
    const query = page.getByRole("searchbox", { name: "기사 검색" });
    await query.fill("한미 정상회담");
    await expect(links).toHaveCount(1);
    const target = route + "?date=" + date + "&story=4559#news-4559";
    await expect(links).toHaveAttribute("href", target);
    await links.press("Enter");
    await expect(page).toHaveURL(target);
    await expect(page.locator("#news-4559")).toBeFocused();
    await expect(page.getByRole("button", { name: "오류 신고" })).toBeVisible();
    await expect(page.getByText("문장 근거", { exact: true })).toBeVisible();
    await expect(page.getByText("관련 보도", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "1번째 문장 근거 1건 보기" }).click();
    await expect(page.locator("#claim-0")).toBeFocused();
    await expect(page.locator("#claim-0 a")).toHaveAttribute("href", direct.url);
    await page.getByRole("link", { name: label, exact: true }).press("Enter");
    await expect(query).toHaveValue("한미 정상회담");
    await expect(page.getByRole("combobox", { name: "기사 정렬" })).toHaveValue("sources");
    await expect(page.locator(prefix + 4559)).toBeFocused();
    expect(calls).toBe(1);
  });

  test(route + " 검색 결과 주소와 과거 해시 주소에서 같은 기사를 복원하고 읽기 설정을 반영한다", async ({ page }) => {
    await page.route("**/api/briefings/**", request => request.fulfill({ json: example }));
    const path = route + "?date=" + date;
    await page.goto(path);
    for (const digestSize of ["compact", "standard", "deep"]) {
      await page.evaluate(value => {
        localStorage.setItem("achim-gyeol-reader-preferences", JSON.stringify({ digestSize: value }));
      }, digestSize);
      const legacy = digestSize === "standard";
      await page.goto(path + (legacy ? "#news-4559" : "&story=4559"));
      if (legacy) await page.reload();
      await expect(page).toHaveURL(path + "&story=4559#news-4559");
      const paragraphs = page.locator("[data-article-body] p");
      await expect(paragraphs).toHaveCount(digestSize === "compact" ? 1 : 2);
      const inline = page.locator("[data-article-body] a");
      await expect(inline).toHaveCount(digestSize === "deep" ? 1 : 0);
      if (digestSize === "compact") {
        await page.getByRole("button", { name: "전문과 해설 읽기" }).click();
        await expect(paragraphs).toHaveCount(2);
      }
      await expect(page.getByText("별도의 배경 설명입니다.", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: label, exact: true }).click();
      await expect(page.locator(prefix + 4559)).toBeVisible();
    }
  });
}
