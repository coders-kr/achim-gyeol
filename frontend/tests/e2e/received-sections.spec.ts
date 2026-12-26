import { expect, test, type Page } from "@playwright/test";
import archiveStories from "../../components/prototype/archive-fixture.json";

const date = "2026-09-16";
const url = `/briefing/delivery/?date=${date}`;

async function loadSections(page: Page, categories: string[], leadImageUrl?: string) {
  const stories = categories.map((category, index) => ({
    ...archiveStories[index % archiveStories.length], id: 8100 + index, category, imageUrl: index === 0 ? leadImageUrl : undefined,
  }));
  await page.route("**/api/**", route => route.fulfill({ json: {
    id: 315, briefingDate: date, dateLabel: "9월 16일", readMinutes: 9, productionReady: true, stories,
  } }));
  await page.goto(url);
  return page.locator("[data-received-story]");
}

test("edition sections reflect actual counts and preserve editorial order, story identity and return focus", async ({ page }) => {
  const categories = Array.from({ length: 19 }, (_, index) =>
    index === 18 ? "e스포츠" : index % 3 === 0 ? "사회" : "문화");
  const rows = await loadSections(page, categories);
  const section = page.getByRole("combobox", { name: "뉴스 분야" });
  await expect(rows).toHaveCount(19);
  await expect(section.locator("option")).toHaveText(["전체 19건", "사회 6건", "문화 12건", "e스포츠 1건"]);
  await section.selectOption("문화");
  await expect(rows).toHaveCount(12);
  const ids = categories.flatMap((category, index) => category === "문화" ? [String(8100 + index)] : []);
  expect(await rows.evaluateAll(items => items.map(item => item.getAttribute("data-received-story")))).toEqual(ids);
  await expect(rows.first()).toHaveAttribute("data-lead", "false");
  const opener = page.locator("#received-story-8102");
  await opener.press("Enter");
  await expect(page).toHaveURL(/date=2026-09-16&story=8102#news-8102$/);
  await page.getByRole("link", { name: "뉴스 목록", exact: true }).press("Enter");
  await expect(opener).toBeFocused();
  await expect(section).toHaveValue("문화");
  await page.getByRole("button", { name: "전체 보기" }).press("Enter");
  await expect(section).toBeFocused();
  await expect(rows).toHaveCount(19);
  await expect(rows.first()).toHaveAttribute("data-lead", "true");
  await expect(rows.last()).toHaveAttribute("href", url + "&story=8118#news-8118");
});

test("a single subject needs no filter and retains the full edition", async ({ page }) => {
  const rows = await loadSections(page, ["스포츠", "스포츠"]);
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("combobox", { name: "뉴스 분야" })).toHaveCount(0);
});

test("a category stays one reading sequence through next, last, return and resume", async ({ page }) => {
  await loadSections(page, ["문화", "경제", "문화", "경제", "사회", "경제"]);
  const section = page.getByRole("combobox", { name: "뉴스 분야" });
  await section.selectOption("경제");
  const opener = page.locator("#received-story-8101");
  await opener.press("Enter");
  await expect(page.getByLabel("경제 3건 중 1번째")).toBeVisible();
  await page.getByRole("link", { name: "다음 경제 기사", exact: true }).press("Enter");
  await expect(page).toHaveURL(/#news-8103$/);
  await expect(page.getByLabel("경제 3건 중 2번째")).toBeVisible();
  await page.getByRole("link", { name: "뉴스 목록", exact: true }).press("Enter");
  await expect(opener).toBeFocused();
  await expect(section).toHaveValue("경제");
  await page.getByRole("link", { name: "이어서 읽기" }).click();
  await expect(page).toHaveURL(/#news-8105$/);
  await expect(page.getByRole("link", { name: /^다음/ })).toHaveCount(0);
  await page.getByRole("link", { name: "경제 목록으로" }).click();
  await expect(page.getByText("3 / 3편 열어봄")).toBeVisible();
});

test("a failed lead photo gives its desktop column back to the headline", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const missing = "https://example.org/missing-edition-photo.jpg";
  await page.route(missing, route => route.fulfill({ status: 404 }));
  const rows = await loadSections(page, ["사회", "경제"], missing);
  const lead = rows.first();
  await expect(lead).toBeVisible();
  await expect(lead.locator("figure")).toHaveCount(0);
  await expect.poll(() => lead.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(" ").length)).toBe(1);
});
