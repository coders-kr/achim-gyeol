import { expect, test, type Page } from "@playwright/test";

const date = "2024-04-15";
const recipient = `/briefing/delivery/?date=${date}`;
const preview = `/briefing/delivery/preview/?date=${date}`;
const viewports = [
  { width: 360, height: 800 }, { width: 390, height: 844 },
  { width: 768, height: 1024 }, { width: 1440, height: 900 },
];
const longTitle = "한글제목을절대로자르지않고읽기쉽게줄바꿈하는지확인하는검증용제목".repeat(3);

function edition(count = 29) {
  return {
    id: 203, briefingDate: date, dateLabel: "4월 15일 월요일", productionReady: true,
    stories: Array.from({ length: count }, (_, index) => ({
      id: 700 + index,
      title: index === 0 ? longTitle : `검증용 기사 ${index + 1}번`,
      category: index === 27 ? "e스포츠" : "경제",
      summary: "첫 소식의 전체 맥락입니다. 요약에는 두 번째 문장도 남아 있어요.",
      oneLineSummary: "검증용 핵심 한 줄입니다.",
      plainExplanation: "어려운 표현을 풀어서 설명합니다.",
      whyItMatters: "왜 확인할 가치가 있는지 전합니다.",
      sources: [{ publisher: "검증 원문", url: "https://news.example/article" }, { publisher: "열면 안 되는 링크", url: "javascript:alert(1)" }],
      imageUrl: index === 0 ? "http://127.0.0.1:4173/og-v2.png" : undefined,
      imagePublisher: "검증 사진",
    })),
  };
}

async function mockEdition(page: Page, data = edition()) {
  await page.route(`**/api/briefings/${date}`, route => route.fulfill({ json: data }));
}

test("received news shares the homepage type and green-neutral brand system", async ({ page }) => {
  await mockEdition(page, edition(2));
  await page.goto(recipient);
  const surface = page.locator("main");
  await expect(page.getByRole("link", { name: "아침결 홈" })).toBeVisible();
  const theme = await surface.evaluate(element => {
    const styles = getComputedStyle(element);
    const mark = element.querySelector("header a i");
    return {
      font: styles.fontFamily,
      background: styles.backgroundColor,
      ink: styles.color,
      action: styles.getPropertyValue("--action").trim(),
      brand: mark ? getComputedStyle(mark).backgroundColor : "",
      logo: element.querySelector("header a")?.textContent?.trim(),
    };
  });
  expect(theme.font).toMatch(/suit/i);
  expect(theme.background).toBe("rgb(255, 255, 255)");
  expect(theme.ink).toBe("rgb(23, 35, 29)");
  expect(theme.action).toBe("#0b3d2e");
  expect(theme.brand).toBe("rgb(10, 116, 86)");
  expect(theme.logo).toBe("아침결");
  await page.locator("#received-story-700").click();
  await expect(page.locator("#news-700")).toBeFocused();
  await expect(page.locator("#news-700")).toHaveCSS("font-family", /suit/i);
  await expect(page.locator("[data-article-body] p").first()).toHaveCSS("color", "rgb(23, 31, 43)");
});

test("received edition shows titles in order without repeating notification snippets", async ({ page }) => {
  const sample = edition(7);
  const categories = ["정책", "정책", "테크", "생활", "문화", "국제", "스포츠"];
  sample.stories.forEach((story, i) => {
    story.category = categories[i];
    story.oneLineSummary = `분야별 새 소식 ${i}번의 범위가 달라졌어요.`;
  });
  await mockEdition(page, sample);
  await page.goto(recipient);
  await expect(page.locator("[data-received-story]")).toHaveCount(7);
  await expect(page.locator("[data-received-story] strong")).toHaveText(sample.stories.map(story => story.title));
  await expect(page.getByText(/분야별 새 소식/)).toHaveCount(0);
  await expect(page.locator("#received-story-706")).toBeVisible();
  await page.getByRole("combobox", { name: "뉴스 분야" }).selectOption("스포츠");
  await expect(page.locator("[data-received-story]")).toHaveCount(1);
  await expect(page.locator("#received-story-706")).toContainText(sample.stories[6].title);
});

test("the latest issue keeps its actual publication date and a stable list when filtering", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date("2024-04-17T00:00:00Z"));
  const data = edition(3);
  data.stories[1].category = "국제";
  await page.route("**/api/briefings/today", route => route.fulfill({ json: data }));
  await page.goto("/briefing/delivery/");
  await expect(page.getByRole("status")).toContainText("새 발행이 늦어지고 있어요");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("아침 뉴스");
  await expect(page.locator("time")).toHaveText("2024년 4월 15일 월요일");
  await page.evaluate(() => document.fonts.ready);
  const list = page.locator("#received-story-list");
  const top = (await list.boundingBox())!.y;
  await page.getByRole("combobox", { name: "뉴스 분야" }).selectOption("국제");
  await expect(page.getByRole("button", { name: "전체 보기" })).toBeVisible();
  expect(Math.abs((await list.boundingBox())!.y - top)).toBeLessThanOrEqual(1);

  // The service worker can serve an older issue with HTTP 200 while offline.
  await page.route("**/api/briefings/today", route => route.fulfill({
    headers: { "X-Achim-Offline": "1" },
    json: { ...data, briefingDate: "2024-04-12", dateLabel: "4월 12일 금요일" },
  }));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("이 기기에 저장된 뉴스레터");
  await expect(page.locator("time")).toHaveAttribute("datetime", "2024-04-12");
  await expect(page.getByText("최근 발행")).toHaveCount(0);

  await page.route("**/api/briefings/today", route => route.fulfill({ status: 503 }));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("이 기기에 저장된 뉴스레터");
  await expect(page.locator("time")).toHaveAttribute("datetime", date);
  await expect(page.getByText("최근 발행")).toHaveCount(0);
  await page.route("**/api/briefings/today", route => route.fulfill({ json: data }));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("새 발행이 늦어지고 있어요");
});

test("all titles stay in the received edition and keyboard open/return preserves position", async ({ page }) => {
  let requests = 0;
  await page.route(`**/api/briefings/${date}`, route => { requests++; return route.fulfill({ json: edition() }); });
  await page.goto(recipient);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("아침 뉴스");
  await expect(page.locator("time")).toHaveText("2024년 4월 15일 월요일 발행");
  await expect(page.getByText("최근 발행")).toHaveCount(0);
  await expect(page.locator("[data-received-story]")).toHaveCount(29);
  await expect(page.getByRole("searchbox", { name: "기사 검색" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);
  const last = page.locator("#received-story-728");
  await last.press("Enter");
  await expect(page).toHaveURL(/date=2024-04-15&story=728#news-728$/);
  await expect(page.locator("#news-728")).toBeFocused();
  await expect(page.locator("[data-article-body]")).toBeVisible();
  await expect(page.locator("[data-article-body] p")).toHaveText(["첫 소식의 전체 맥락입니다.", "요약에는 두 번째 문장도 남아 있어요."]);
  await expect(page.getByRole("link", { name: "검증 원문" })).toHaveAttribute("href", "https://news.example/article");
  await expect(page.getByText("열면 안 되는 링크")).toHaveCount(0);
  await page.getByRole("link", { name: /이전 기사/ }).click();
  await expect(page.locator("#news-727")).toBeFocused();
  await page.getByRole("link", { name: "뉴스 목록", exact: true }).click();
  await expect(page.locator("[data-received-story]")).toHaveCount(29);
  await expect(last).toBeFocused();
  await expect(last).toContainText("열어봄");
  await page.goBack();
  await expect(page.locator("#news-727")).toBeFocused();
  expect(requests).toBe(1);
});

test("article photos keep their aspect ratio and long Korean wraps at every viewport", async ({ page }) => {
  test.setTimeout(45_000);
  await mockEdition(page, edition(2));
  await page.setViewportSize(viewports[0]);
  await page.goto(recipient);
  const first = page.locator("#received-story-700");
  await expect(first).toBeVisible({ timeout: 10_000 });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect(first).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await first.click();
    const article = page.locator("#news-700");
    const image = article.getByRole("img");
    await expect(article).toBeFocused();
    await expect(article.getByRole("heading", { level: 1 })).toHaveText(longTitle);
    await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const dimensions = await image.evaluate(element => {
      const img = element as HTMLImageElement;
      return { actual: img.width / img.height, original: img.naturalWidth / img.naturalHeight };
    });
    expect(dimensions.actual).toBeCloseTo(dimensions.original, 1);
    const body = await article.locator("[data-article-body]").boundingBox();
    expect(body!.y).toBeGreaterThan((await image.boundingBox())!.y);
    await page.getByRole("button", { name: "크게" }).press("Space");
    await expect(page.getByRole("button", { name: "크게" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("link", { name: "뉴스 목록", exact: true }).click();
    await expect(first).toBeFocused();
  }
});

test("dated links fail honestly, retry, and fall back only to the same saved edition", async ({ page }) => {
  let reply: "wrong" | "correct" | "offline" = "wrong";
  await page.route(`**/api/briefings/${date}`, route => reply === "offline"
    ? route.fulfill({ status: 503, body: "" })
    : route.fulfill({ json: { ...edition(2), briefingDate: reply === "wrong" ? "2024-04-16" : date } }));
  await page.route("**/api/briefings/2024-04-16", route => route.fulfill({ status: 503, body: "" }));
  await page.goto(recipient + "#news-701");
  await expect(page.getByRole("heading", { name: "뉴스레터를 열지 못했어요" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);
  reply = "correct";
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.locator("#news-701")).toBeFocused();
  reply = "offline";
  await page.reload();
  await expect(page.getByText("이 기기에 저장된 뉴스레터", { exact: false })).toBeVisible();
  await expect(page.locator("#news-701")).toBeVisible();
  await page.goto("/briefing/delivery/?date=2024-04-16");
  await expect(page.getByRole("heading", { name: "뉴스레터를 열지 못했어요" })).toBeVisible();
  await expect(page.locator("[data-received-story]")).toHaveCount(0);
  await page.goto("/briefing/delivery/?date=2024-02-30");
  await expect(page.getByRole("heading", { name: "발행일 링크를 확인해 주세요" })).toBeVisible();
});

test("missing images and outdated article links do not hide the remaining headlines", async ({ page }) => {
  const data = edition(2);
  await mockEdition(page, {
    ...data,
    stories: data.stories.map((story, index) => index === 0
      ? { ...story, backgroundContext: "", whyItMatters: "", whatToWatch: "" }
      : story),
  });
  await page.route("**/og-v2.png", route => route.fulfill({ status: 404, body: "" }));
  await page.goto(recipient + "#news-999");
  await expect(page.getByText("이 링크의 기사는 현재 편에서 찾을 수 없어요.", { exact: false })).toBeVisible();
  await expect(page.locator("[data-received-story]")).toHaveCount(2);
  await page.locator("#received-story-700").click();
  await expect(page.locator("#news-700 figure")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "쉽게 풀어 보면" })).toBeVisible();
  await expect(page.locator("#news-700").getByText("이 뉴스의 맥락", { exact: true })).toHaveCount(0);
  await mockEdition(page, edition(0));
  await page.goto(recipient);
  await expect(page.getByRole("heading", { name: "이번 뉴스레터에 기사가 없어요" })).toBeVisible();
  await expect(page.getByRole("link", { name: "지난 뉴스 보기" })).toHaveAttribute("href", "/archive/");
});

test("dated empty editions offer the archive first and keep keyboard focus across same-date retries", async ({ page }) => {
  const calls: string[] = [];
  let release = () => {};
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/briefings/**", async route => {
    calls.push(new URL(route.request().url()).pathname);
    if (calls.length === 1) return route.fulfill({ status: 503, body: "" });
    if (calls.length === 2) { await waiting; return route.fulfill({ json: edition(0) }); }
    return route.fulfill({ json: edition(2) });
  });
  await page.goto(recipient);
  const title = page.getByRole("heading", { level: 1 });
  const retry = page.getByRole("button", { name: "다시 불러오기" });
  const archive = page.getByRole("link", { name: "지난 뉴스 보기" });
  await expect(title).toHaveText("뉴스레터를 열지 못했어요");
  await expect(page.locator("time")).toHaveText("2024년 4월 15일");
  await expect(page.locator("section").getByRole("button").first()).toBeVisible();
  await retry.press("Enter");
  await expect(title).toHaveText("뉴스레터를 불러오고 있어요");
  await expect(title).toBeFocused();
  release();
  await expect(title).toHaveText("이번 뉴스레터에 기사가 없어요");
  await expect(title).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(archive).toBeFocused();
  await expect(archive).toHaveAttribute("href", "/archive/");
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    expect((await archive.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.keyboard.press("Tab");
  await expect(retry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("아침 뉴스");
  await expect(title).toBeFocused();
  expect(calls).toEqual(Array(3).fill(`/api/briefings/${date}`));
});

test("undated, malformed, partial, and truly empty editions never imply the same status", async ({ page }) => {
  test.setTimeout(60_000);
  let latest = edition(0);
  await page.route("**/api/briefings/today", route => route.fulfill({ json: latest }));
  await page.goto("/briefing/delivery/");
  await expect(page.getByRole("heading", { name: "이번 뉴스레터에 기사가 없어요" })).toBeVisible();
  await expect(page.locator("time")).toHaveAttribute("datetime", date);
  latest = { ...edition(0), briefingDate: "" };
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.locator("time")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "이번 뉴스레터에 기사가 없어요" })).toBeVisible();
  await page.goto("/briefing/delivery/?date=2024-02-31");
  await expect(page.getByRole("heading", { name: "발행일 링크를 확인해 주세요" })).toBeVisible();
  await expect(page.getByRole("button", { name: "다시 불러오기" })).toHaveCount(0);
  await expect(page.locator("time")).toHaveCount(0);
  await mockEdition(page, { ...edition(1), productionReady: false });
  await page.goto(recipient);
  await expect(page.getByText(/최종 발행본이 아니에요/)).toBeVisible();
  await expect(page.locator("[data-received-story]")).toHaveCount(1);
  await mockEdition(page, edition(0));
  await page.goto(preview);
  await expect(page.getByRole("heading", { level: 2, name: "이번 뉴스레터에 기사가 없어요" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  latest = { ...edition(1), briefingDate: "" };
  await page.goto("/briefing/delivery/preview/");
  await expect(page.getByRole("heading", { level: 2, name: "뉴스레터를 열지 못했어요" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("article shows corrections, the complete story and all context without opening accordions", async ({ page }) => {
  test.setTimeout(60_000);
  const data = edition(1);
  const repeated = "서울시가 어린이 버스 지원 대상을 확대했다.";
  const start = "새 기준은 2027년 3월부터 적용된다.";
  const caution = "지역별 접수 일정은 아직 확인되지 않았다.";
  const background = "기존에는 정해진 연령대에만 지원을 제공했다.";
  const followUp = "시청은 월요일에 접수 창구를 공개한다.";
  const correction = "기사에 인용한 조례의 이름을 바로잡았습니다.";
  const sources = [
    { publisher: "검증 원문", url: "https://news.example/article" },
    { publisher: "추가 원문", url: "https://other.example/article" },
  ];
  await mockEdition(page, {
    ...data, stories: data.stories.map(story => ({
      ...story, title: "서울시 어린이 버스 지원 대상 확대", oneLineSummary: repeated, summary: `${repeated} ${start}`,
      plainExplanation: "이용할 수 있는 가족이 더 많아진다.", backgroundContext: background, uncertainty: caution,
      whatToWatch: followUp, corrections: [{ correctedAt: "2024-04-15T01:10:00Z", reason: correction }],
      verificationStatus: "DEVELOPING", sources, claims: [{ statement: start, sources }],
    })),
  });
  await page.setViewportSize(viewports[0]);
  await page.goto(recipient + "#news-700");
  const article = page.locator("#news-700");
  await expect(article).toBeVisible({ timeout: 10_000 });
  await expect(article).toBeFocused();
  const easyExplanation = article.getByText("이용할 수 있는 가족이 더 많아진다.", { exact: true });
  const paragraphs = article.locator("[data-article-body] p");
  await expect(article.getByRole("heading", { name: "쉽게 풀어 보면" })).toBeVisible();
  await expect(easyExplanation).toBeVisible();
  await expect(article.locator("[data-article-body]")).toBeVisible();
  await expect(paragraphs).toHaveText([repeated, start]);
  await expect(article.getByText("추가 확인 중")).toBeVisible();
  const caveat = article.getByText(caution, { exact: true });
  await expect(caveat).toBeVisible();
  const photo = article.getByRole("img");
  await expect.poll(() => photo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect((await article.getByRole("heading", { name: "바로잡은 내용" }).boundingBox())!.y).toBeLessThan((await photo.boundingBox())!.y);
  await expect(article.getByText("이용할 수 있는 가족이 더 많아진다.")).toBeVisible();
  await expect(article.getByText(correction, { exact: false })).toBeVisible();
  await expect(article.getByRole("heading", { name: "원문과 출처" })).toBeVisible();
  await expect(article.getByText(background, { exact: true })).toBeVisible();
  await expect(article.locator("details").getByText(background, { exact: true })).toHaveCount(0);
  await expect(article.getByText(data.stories[0].whyItMatters, { exact: true })).toBeVisible();
  await expect(article.getByText(followUp, { exact: true })).toBeVisible();
  const evidence = article.locator("details").filter({ has: page.locator("summary", { hasText: "근거 확인" }) });
  await evidence.locator("summary").press("Enter");
  await expect(evidence).toHaveAttribute("open", "");
  await expect(evidence.getByText(start, { exact: false })).toBeVisible();
  await expect(evidence.getByRole("link", { name: "검증 원문" })).toHaveAttribute("href", sources[0].url);
  await expect(evidence.getByRole("link", { name: "추가 원문" })).toHaveAttribute("href", sources[1].url);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the check shortcut follows real cautions, then next steps, and disappears when neither exists", async ({ page }) => {
  const data = edition(3);
  const followUp = "시청은 다음 주에 접수 창구를 공개한다.";
  const caution = "추가 모집 규모는 아직 확정되지 않았다.";
  await mockEdition(page, {
    ...data, stories: data.stories.map((story, index) => ({
      ...story, verificationStatus: "VERIFIED", whatToWatch: index < 2 ? followUp : undefined,
      uncertainty: index === 0 ? caution : undefined,
    })),
  });
  await page.goto(recipient);
  await expect(page.locator("#received-story-700")).toContainText(followUp);
  await page.locator("#received-story-700").press("Enter");
  const jump = page.getByRole("button", { name: "확인할 점 보기", exact: true });
  for (const [id, text] of [[700, caution], [701, followUp]] as const) {
    const article = page.locator(`#news-${id}`);
    await expect(article).toBeFocused();
    await jump.press("Enter");
    const section = article.locator("[data-reading-section]").filter({ hasText: text });
    await expect(section).toBeFocused();
    await expect(section.getByRole("heading")).toBeInViewport();
    await expect(page).toHaveURL(recipient + `&story=${id}#news-${id}`);
    await page.getByRole("link", { name: "다음 뉴스", exact: true }).press("Enter");
  }
  await expect(page.locator("#news-702")).toBeFocused();
  await expect(jump).toHaveCount(0);
  await expect(page.getByRole("button", { name: "원문 1건 보기" })).toBeVisible();
});

test("the originals shortcut focuses the source heading without losing the dated article or opening a second URL", async ({ page }) => {
  const data = edition(1);
  // The second fixture URL is unsafe. Neither the count nor the rendered links may include it.
  await mockEdition(page, data);
  const target = recipient + "#news-700";
  await page.goto(target);
  const article = page.locator("#news-700");
  await expect(article).toBeFocused();
  const jump = article.getByRole("button", { name: "원문 1건 보기" });
  await expect(jump).toBeVisible();
  expect((await jump.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await jump.press("Enter");
  const heading = page.locator("#received-sources");
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(article.getByRole("link", { name: /검증 원문.*관련 보도/ })).toHaveAttribute("href", data.stories[0].sources[0].url);
  await expect(article.getByText("열면 안 되는 링크")).toHaveCount(0);
  await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === recipient + "&story=700#news-700");
});

test("email prototype fits the complete message and a title opens the same dated web article", async ({ page }) => {
  const previewCalls: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`**/api/briefings/${date}`, route => {
    if (page.url().includes("/preview/")) previewCalls.push(route.request().headers()["x-achim-device"] ?? "anonymous");
    return route.fulfill({ json: edition() });
  });
  await page.goto(preview);
  await expect(page.getByText("실제로 발송한 메일은 아니에요", { exact: false })).toBeVisible();
  const iframe = page.locator("iframe[title='아침결 이메일 본문 시안']");
  const mail = iframe.contentFrame();
  await expect(mail.getByRole("heading", { name: "어제의 핵심 뉴스" })).toBeVisible();
  const last = mail.getByRole("link", { name: /검증용 기사 29번/ });
  await expect(last).toHaveAttribute("href", `http://127.0.0.1:4173${recipient}#news-728`);
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect.poll(() => iframe.evaluate(element => {
      const frame = element as HTMLIFrameElement;
      const doc = frame.contentDocument;
      return !!doc?.body && frame.clientHeight >= doc.body.getBoundingClientRect().height
        && doc.documentElement.scrollWidth <= frame.clientWidth
        && document.documentElement.scrollWidth <= innerWidth;
    })).toBe(true);
  }
  const filePromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "메일 파일 받기" }).click();
  expect((await filePromise).suggestedFilename()).toBe(`achim-gyeol-${date}-preview.eml`);
  expect(previewCalls).toEqual(["anonymous"]);
  await last.click();
  await expect(page).toHaveURL(/delivery\/\?date=2024-04-15&story=728#news-728$/);
  await expect(page.locator("#news-728")).toBeFocused();
  await expect(page.locator("[data-article-body]")).toBeVisible();
  expect(errors).toEqual([]);
});

test("public reader and its existing article links do not switch to the newsletter surface", async ({ page }) => {
  await mockEdition(page, edition(2));
  await page.goto(`/briefing/?date=${date}`);
  await expect(page.getByRole("searchbox", { name: "기사 검색" })).toBeVisible();
  await expect(page.locator("[data-received-story]")).toHaveCount(0);
  await page.goto(`/briefing/?date=${date}#news-701`);
  await expect(page.locator("#news-701")).toBeFocused();
  await expect(page.getByRole("link", { name: "기사 목록", exact: true })).toBeVisible();
});
