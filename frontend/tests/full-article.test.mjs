import assert from "node:assert/strict";
import test from "node:test";
import { explainHeadline } from "../lib/reading-guide.ts";
import { articleEvidence, composeFullArticle } from "../lib/received-reading.ts";

const base = {
  title: "시내버스 환승 제도 변경", category: "생활", verificationStatus: "VERIFIED",
  oneLineSummary: "환승 조건이 달라졌다.", sources: [],
};
test("긴 기사에서 원고 순서, 조건, 숫자, 마지막 문장과 맥락을 보존한다", () => {
  const lines = [
    "시는 시내버스 환승 제도를 바꿨다.", "평일 환승 시간은 30분이다.", "주말 환승 시간은 45분이다.",
    "막차에는 예외를 둔다.", "같은 노선을 다시 타면 할인되지 않는다.", "하차할 때도 교통카드를 찍어야 한다.",
    "기존 정기권은 유효 기간까지 쓸 수 있다.", "적용 시점은 1월 3일이다.",
  ];
  const article = composeFullArticle({
    ...base, summary: lines.join(" "), plainExplanation: lines[2],
    backgroundContext: "외곽 정류장에는 버스가 드물게 왔다.",
    whyItMatters: "기다리는 시간이 긴 구간도 혜택을 받는다.",
    whatToWatch: "시는 월요일부터 안내문을 배포한다.",
  });
  assert.deepEqual(article.body, lines);
  assert.deepEqual(article.explanation, []);
  assert.equal(article.background.length, 1);
  assert.equal(article.impact.length, 1);
  assert.equal(article.watch.length, 1);
});
test("원고가 없는 구판만 알림 문구로 대체하고 없는 사실을 만들지 않는다", () => {
  assert.deepEqual(composeFullArticle(base).body, [base.oneLineSummary]);
  assert.deepEqual(composeFullArticle({ ...base, oneLineSummary: "" }).body, []);
});
test("정정 전 알림과 설명의 낡은 숫자를 본문에 되살리지 않는다", () => {
  const result = composeFullArticle({
    ...base, summary: "대상은 30명이다.", oneLineSummary: "대상은 40명이다.",
    backgroundContext: "기존 안내문은 40명으로 안내했다.", corrections: [{reason: "인원 정정"}],
  });
  assert.deepEqual(result.body, ["대상은 30명이다."]);
  assert.doesNotMatch(JSON.stringify(result), /40명/);
});
test("출처가 엇갈리는 숫자를 추가 사실로 단정하지 않는다", () => {
  const result = composeFullArticle({
    ...base, verificationStatus: "CONFLICTING", summary: "신청을 받는다.",
    uncertainty: "접수 일자는 아직 확인되지 않았다.",
    claims: [{statement:"기간은 2주다.",sources:[]}],
  });
  assert.deepEqual(result.extra, []);
  assert.deepEqual(result.cautions, ["접수 일자는 아직 확인되지 않았다."]);
});

test("본문과 근거가 일치하면 날짜·점수 표기 안에서 문단을 나누지 않는다", () => {
  const lines = ["한국의 최종 스코어는 3대2.", "결승 일정은 2026. 12. 18. 오후로 잡혔다."];
  const claims = lines.map(statement => ({statement, sources: []}));
  assert.deepEqual(composeFullArticle({...base, summary:lines.join(" "), claims}).body, lines);
});
test("구판의 신청 기한은 두 출처가 있으면 놓치지 않고 같은 사실은 한 번만 쓴다", () => {
  const sources = [{url:"https://a.example/a"},{url:"https://b.example/b"}];
  const summary = "참여 사업자를 모집한다.";
  const deadline = "신청 기한은 다음 달 3일이다.";
  const claims = [summary, deadline].map(statement => ({statement, sources}));
  const result = composeFullArticle({...base, summary, oneLineSummary:deadline, claims});
  assert.deepEqual(result.body,[summary]);
  assert.deepEqual(result.extra,[deadline]);
});
test("본문과 근거가 부족할 때 확인 안 된 알림 숫자를 대신 쓰지 않는다", () => {
  const article = composeFullArticle({...base, summary:"", oneLineSummary:"임시 열람실은 93석이다.",
    uncertainty:"일부 수치는 두 출처에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요."});
  assert.deepEqual(article.body,[]);
});
test("예보와 관측을 구분하고 실제 적설량을 추정하지 않는다", () => {
  const story = { ...base, title: "성탄절 충청·전라·제주에 눈, 오후부터 기온 하강 전망",
    summary: "성탄절인 25일 충청·전라·제주에 눈이 내릴 전망이다. 25일 오후부터 기온도 크게 떨어질 것으로 예보됐다." };
  assert.match(explainHeadline(story).text, /관측/);
  assert.equal(explainHeadline({ ...story, summary: "" }), null);
  assert.equal(explainHeadline({ ...story, corrections: [{}] }), null);
  assert.equal(explainHeadline({ ...story, verificationStatus: "CONFLICTING" }), null);
});
test("한미 정상회담과 대미 현안 회의의 단계가 다름을 설명하고 회의가 없는 기사에 적용하지 않는다", () => {
  const story = { ...base, title: "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의",
    summary: "이재명 대통령이 대미 현안 회의를 열어 한미 정상회담 후속 대응을 논의했다." };
  assert.match(explainHeadline(story).text, /방향을 검토/);
  assert.equal(explainHeadline({ ...story, summary: "" }), null);
});

// December 25 edition, story 4557. The first sentence has no direct evidence
// for its duration. The next sentence has its own three source links.
const prior = "노태악 전 중앙선거관리위원장이 24일 외유성 출장 의혹으로 특검에서 약 11시간 조사받았다.";
const followUp = "노 전 위원장이 피의자로 출석한 것은 지방선거 투표용지 부족 사태 이후 수사본부와 특검팀이 꾸려진 이래 처음이다.";
const datedReport = {
  title: "노태악 전 선관위원장, 외유성 출장 의혹으로 특검 조사",
  summary: prior + " " + followUp,
  verificationStatus: "DEVELOPING",
  claims: [
    { statement: prior, sources: [] },
    { statement: followUp, sources: [
      { url: "https://www.newspim.com/news/view/20261224001095" },
      { url: "https://view.asiae.co.kr/article/2026122421065479490" },
      { url: "https://www.yna.co.kr/view/AKR20261224037952004?input=1195m" },
    ] },
  ],
};
test("같은 사건에서 직함을 줄인 다음 문장은 자신의 근거만 유지한다", () => {
  assert.deepEqual(composeFullArticle(datedReport).body, [prior, followUp]);
  assert.deepEqual(articleEvidence(datedReport).map(item => item.sources.length), [0, 3]);
});
test("직전 문장, 전체 이름, 직함이나 공통 사건이 빠지면 약칭만으로 근거를 옮기지 않는다", () => {
  const { title } = datedReport;
  for (const change of [
    { summary: followUp }, { summary: prior },
    { title: title.replace("노태악", "다른이") },
    { title: title.replace("선관위원장", "다른직함") },
    { title: title.replace("특검", "별건") },
    { summary: prior.replace("특검에서", "다른곳에서") + " " + followUp },
    { summary: prior.replace(" 전 ", " 현 ") + " " + followUp },
  ]) {
    const visible = articleEvidence({ ...datedReport, ...change });
    assert.ok(!visible.some(item => item.statement === followUp));
  }
});
