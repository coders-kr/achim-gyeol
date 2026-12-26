import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Briefing, Story } from "../../lib/briefing";

const date = "2024-04-15";
const id = 851;
const sources = [
  { publisher: "검증 신문", url: "https://paper.example/news/51", publishedAt: "2024-04-14T10:00:00+09:00" },
  { publisher: "검증 방송", url: "https://radio.example/news/63", publishedAt: "2024-04-14T11:00:00+09:00" },
];
const readers = [
  { name: "공개 뉴스", path: "/briefing/", row: `#list-story-${id}` },
  { name: "받은 뉴스", path: "/briefing/delivery/", row: `#received-story-${id}` },
];

async function openList(
  page: Page,
  reader: typeof readers[number],
  input: Pick<Story, "title" | "summary"> & Partial<Story>,
) {
  const story: Story = {
    id, category: "사회", whyItMatters: "", verificationStatus: "DEVELOPING",
    qualityScore: 60, riskLevel: "LOW", sources,
    checkedClaims: input.claims?.length ?? 0, totalClaims: input.claims?.length ?? 0,
    ...input,
  };
  const edition: Briefing = {
    id: 52, briefingDate: date, dateLabel: "4월 15일 월요일", productionReady: true,
    lead: "", readMinutes: 1, verifiedCount: 0, lastVerifiedAt: "2024-04-15T06:30:00+09:00",
    stories: [story],
  };
  await page.route("**/api/**", route => {
    const request = route.request();
    if (request.method() !== "GET") return route.fulfill({ status: 204 });
    if (new URL(request.url()).pathname !== `/api/briefings/${date}`) return route.fulfill({ status: 404 });
    return route.fulfill({ json: edition });
  });
  await page.goto(`${reader.path}?date=${date}`);
  const row = page.locator(reader.row);
  await expect(row).toContainText(story.title);
  return row;
}

async function readArticle(page: Page, row: Locator) {
  await row.click();
  const article = page.locator(`article#news-${id}`);
  await expect(article).toBeVisible();
  return article;
}

for (const reader of readers) {
  test(`${reader.name}에서 목차로 문장 근거와 해설을 오가고 원문별 인용을 확인한다`, async ({ page }) => {
    const first = "원·달러 환율이 하락했다.";
    const second = "오후 거래에서도 하락세가 이어졌다.";
    const row = await openList(page, reader, {
      title: "원·달러 환율 하락", category: "금융", summary: first + " " + second,
      claims: [{ statement: first, sources }, { statement: second, sources: [sources[1]] }],
      uncertainty: "내일 환율은 알 수 없다.",
    });
    const article = await readArticle(page, row);
    await expect(article).toBeFocused();
    const url = page.url();
    const outline = page.getByRole("navigation", { name: "기사 목차" });
    const trigger = page.getByRole("button", { name: "목차", exact: true });
    const compact = page.viewportSize()!.width < 1200;
    if (compact) {
      await trigger.click();
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(outline).toBeHidden();
      await trigger.press("Enter");
      await expect(outline).toBeVisible();
      await outline.getByRole("button").first().press("Escape");
      await expect(trigger).toBeFocused();
      await expect(outline).toBeHidden();
      await trigger.press("Space");
    }
    await outline.getByRole("button", { name: "문장별 근거" }).press("Enter");
    const summary = article.locator("details > summary").filter({ hasText: /근거 확인|근거와 출처/ });
    await expect(summary).toBeFocused();
    await expect(summary).toBeInViewport();
    await expect(article.locator("details[open] ol")).toContainText(second);
    if (compact) await trigger.click();
    await outline.getByRole("button", { name: "원문과 출처" }).click();
    const heading = article.getByRole("heading", { name: "원문과 출처" });
    await expect(heading).toBeFocused();
    const firstSource = article.locator("footer details").first();
    await firstSource.locator("summary").press("Enter");
    await expect(firstSource.getByRole("listitem")).toHaveCount(1);
    await expect(firstSource).toContainText(first);
    await expect(firstSource).not.toContainText(second);
    if (compact) await trigger.click();
    await outline.getByRole("button", { name: /원화 가치/ }).click();
    await expect(article.getByRole("complementary", { name: "기사 해설" })).toBeFocused();
    await expect(article.getByRole("link", { name: /한국은행 설명/ })).toBeInViewport();
    await expect(page).toHaveURL(url);
    if (compact) await trigger.click();
    await outline.getByRole("button", { name: "기사 처음" }).click();
    await expect(article).toBeFocused();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await page.getByRole("link", { name: /^(뉴스|기사) 목록$/ }).click();
    await expect(row).toBeFocused();
  });

  test(`${reader.name}에서 교통비 기준과 상한이 각각 확인될 때만 예시와 원문 역할을 표시한다`, async ({ page }) => {
    const condition = "시민의 월 대중교통비가 4만 5000원을 넘으면 초과 이용액을 환급한다.";
    const cap = "추가 환급액은 월 최대 1만 원이다.";
    const row = await openList(page, reader, {
      title: "시, 대중교통 추가 환급제 도입",
      summary: "시민이 한 달 대중교통비로 4만 5000원을 넘게 쓰면 초과 이용액을 환급받을 수 있다. " + cap,
      verificationStatus: "VERIFIED",
      sources: [...sources, { publisher: "지역지", url: "https://local.example/news", publishedAt: "2024-04-14T05:30:00Z" }],
      claims: [{ statement: condition, sources }, { statement: cap, sources }],
    });
    const article = await readArticle(page, row);
    const table = article.getByRole("table", { name: /추가 환급 계산 예시/ });
    const cells = table.getByRole("row").last().getByRole("cell");
    await expect(cells).toContainText(["15,000원", "10,000원"]);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.getByRole("button", { name: "크게" }).click();
    await page.addStyleTag({ content: "table :is(th, td) { font-size: 200% }" });
    await expect(table).toBeVisible();
    expect(await table.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await expect(article.locator("footer").getByText("문장 근거")).toHaveCount(2);
    await expect(article.locator("footer").getByText("관련 보도")).toHaveCount(1);
    const source = article.locator("footer a").first();
    await expect(source).toHaveAccessibleName(/원문 보도 .*10:00.*한국 시간/);
    await expect(source.locator("time")).toHaveAttribute("datetime", sources[0].publishedAt);
  });

  for (const unchangedLead of [false, true]) {
    test(`${reader.name}에서 ${unchangedLead ? "한 줄 요약이 유지된" : "한 줄 요약도 바뀐"} 정정은 과거 수치를 다시 보여주지 않는다`, async ({ page }) => {
      const current = "교육에 참여할 수 있는 인원은 최대 42명이다.";
      const old = "교육에 참여할 수 있는 인원은 최대 87명이다.";
      const detail = "참가자는 현장에서 실습한다.";
      const reason = "교육장 수용 인원에 맞춰 모집 정원을 바로잡았습니다.";
      const row = await openList(page, reader, {
        title: "시립 교육원, 여름 실습 과정 모집",
        oneLineSummary: unchangedLead ? detail : old,
        summary: `${current} ${detail}`,
        plainExplanation: "먼저 접수한 87명이 참가한다.",
        backgroundContext: "교육원은 정원을 87명으로 공지했다.",
        whyItMatters: "실습 과정은 최대 87명이 참여할 수 있다.",
        whatToWatch: "선발한 87명에게 개별 연락한다.",
        uncertainty: "정원 87명에 예비 명단을 포함하는지는 확인되지 않았다.",
        claims: [{ statement: old, sources }, { statement: current, sources }],
        corrections: [{ reason, correctedAt: "2024-04-15T08:15:00+09:00" }],
      });

      // The public edition also has a separate feature above the list.
      await expect(row).toContainText(current);
      await expect(page.locator("main")).not.toContainText(/87\s*명/);
      const article = await readArticle(page, row);
      await expect(article).toContainText(reason, { useInnerText: true });
      await expect(article).toContainText(current, { useInnerText: true });
      await expect(article).toContainText(detail, { useInnerText: true });
      const evidence = article.locator("details").filter({ has: page.locator("summary", { hasText: "근거" }) });
      await evidence.locator("summary").click();
      await expect(evidence).toContainText(current, { useInnerText: true });
      await expect(evidence.getByRole("link", { name: sources[0].publisher })).toHaveAttribute("href", sources[0].url);
      // Include collapsed context and evidence as well as the visible text.
      await expect(article).not.toContainText(/87\s*명/);
    });
  }

  test(`${reader.name}에서 다른 사건의 숫자와 공식 용어 설명을 지진 기사의 핵심 근거로 세지 않는다`, async ({ page }) => {
    const response = "지진이 난 구간은 선로 점검을 마쳐야 열차가 다시 다닌다.";
    const unrelated = "대통령은 대표단 73명과 정상회의에 참석한다.";
    const explanation = "열차가 서는 구간은 역 앞에서 대체 버스로 갈아탈 수 있다.";
    const row = await openList(page, reader, {
      title: "해안 지진 발생, 열차 운행 중단",
      oneLineSummary: unrelated, summary: `${response} ${unrelated}`, plainExplanation: explanation,
      claims: [{ statement: unrelated, sources }, { statement: response, sources }],
    });
    await expect(page.locator("main")).not.toContainText(/73명|정상회의/);
    const article = await readArticle(page, row);
    // An unrelated report may remain in the separately disclosed source material.
    await expect(article.getByText(/73명|정상회의/).filter({ visible: true })).toHaveCount(0);
    await expect(article).toContainText(response, { useInnerText: true });
    await expect(article).toContainText(explanation, { useInnerText: true });
    await expect(article).toContainText(/규모는.+에너지.+진도는.+지역/u, { useInnerText: true });
    await expect(article.getByRole("link", { name: /기상청/ })).toHaveAttribute("href", /^https:\/\/(www\.)?weather\.go\.kr\//);
    await article.getByRole("button", { name: /원문 2건/ }).click();
    await expect(article.getByRole("heading", { name: "원문과 출처" })).toBeFocused();
    for (const source of sources) {
      await expect(article.locator("footer").getByRole("link", { name: new RegExp(source.publisher) }))
        .toHaveAttribute("href", source.url);
    }
  });

  test(`${reader.name}에서 같은 수치의 적용 조건과 예외를 모두 읽을 수 있다`, async ({ page }) => {
    const minimum = "신청자가 40명 이상이면 주말 강좌를 연다.";
    const exception = "신청자가 40명 미만이면 주말 강좌를 열지 않는다.";
    const row = await openList(page, reader, {
      title: "도서관, 주말 강좌 개설 기준 발표",
      oneLineSummary: minimum, summary: `${minimum} ${exception}`,
      claims: [{ statement: minimum, sources }, { statement: exception, sources }],
    });
    const article = await readArticle(page, row);
    await expect(article).toContainText(minimum, { useInnerText: true });
    await expect(article).toContainText(exception, { useInnerText: true });
  });

  test(`${reader.name}에서 출처가 없는 미대조 수치를 강조하거나 빈 설명과 원문 링크를 만들지 않는다`, async ({ page }) => {
    const uncertainty = "일부 수치는 두 출처에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요.";
    const row = await openList(page, reader, {
      title: "도서관 임시 열람실 운영", oneLineSummary: "임시 열람실은 93석이다.",
      summary: "", uncertainty, sources: [], claims: [], evidenceAvailable: false,
    });
    await expect(page.locator("main")).not.toContainText("93석");
    const article = await readArticle(page, row);
    await expect(article).toContainText(uncertainty, { useInnerText: true });
    await expect(article.getByRole("heading", { name: /^핵심|^쉽게|^원문과 출처/ })).toHaveCount(0);
    await expect(article.getByRole("button", { name: /원문/ })).toHaveCount(0);
    await expect(article.locator('a[href^="https://"]')).toHaveCount(0);
  });
}
