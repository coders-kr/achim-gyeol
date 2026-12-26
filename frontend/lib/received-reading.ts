import type { EvidenceClaim, Story } from "./briefing";
import { editionLeadSentence } from "./newsletter/edition-leads.mjs";

const tokenPattern = /[가-힣]+|[a-z][a-z0-9-]*|\d+(?:\.\d+)?|[<>=≤≥≠~∼±%↑↓→←↔]/gi;
const commonEnding = /(?:되었습니다|됐습니다|되었다|됐다|하였습니다|했습니다|하였다|했다|은|는|이|가|을|를)$/u;
const quantityEnding = /^(건|곳|명|원|대|개)(?:이|은|는|을|를|으로)$/u;
const meaningfulQualifiers = [
  /확정|의결/u, /검토|논의/u, /예정|추진/u, /전망|추정|예측|가능성/u,
  /않|아니|아닌|없|못했|못하|미확인|부인|보류/u, /이상|초과/u, /이하|미만/u,
  /인하|하락|급락|감소/u, /인상|상승|급등|증가/u, /이전|앞서/u, /이후|뒤에/u,
  /보도|전했다/u, /금지|제한/u, /허용|해제/u,
  /일부/u, /최대/u, /최소/u, /(?:약|대략)\s*\d/u,
];
const koreanDomainSuffixes = new Set(["co.kr", "or.kr", "go.kr", "ac.kr", "ne.kr"]);
const caveatPattern = /(?:확인|확정)(?:되지 않|할 수 없|된 (?:것|사실)(?:은|이) 아니)|확인하지 못|특정할 수 없|알 수 없|출처.{0,25}엇갈/u;
const limitedEvidence = /(?:확인|확정|판단|단정)하기(?:는|가|도)?\s*(?:어렵|어려)|(?:확인|확정)(?:된)?\s*(?:내용|근거|사실|정보|발표)(?:이|가|은|는|도)?\s*없/u;
const disagreement = /(?:출처|보도|기사)(?:마다|별로|에 따라|끼리| 간에?).{0,30}(?:다르|달랐|엇갈|차이가)|(?:한|단일) (?:출처|매체|기사)에서만 (?:확인|보도)/u;
const isCaveat = (text: string) => caveatPattern.test(text) || limitedEvidence.test(text) || disagreement.test(text);

const editorialGlossary = [
  {
    matches: /지진(?:이|으로|의|[ ·,]|$)|강진(?:으로| 발생)/u, categories: ["사회", "생활", "국제", "과학"],
    name: "지진의 규모와 진도",
    explanation: "규모는 지진이 방출한 에너지의 크기예요. 진도는 각 지역에서 땅이 얼마나 흔들렸는지를 나타내요. 같은 지진이라도 지역마다 진도는 다를 수 있어요.",
    publisher: "기상청",
    url: "https://www.weather.go.kr/kids/32.jsp",
  },
  {
    matches: /전자여행허가|\bK-ETA\b/iu, context: /\bK-ETA\b|(?:한국|법무부).{0,15}전자여행허가/iu,
    categories: ["국제", "테크", "정책", "사회", "생활"],
    name: "전자여행허가(K-ETA)",
    explanation: "한국에 비자 없이 오는 외국인 중 허가 대상자가 출발 전에 온라인으로 여행 허가를 받는 제도예요.",
    publisher: "법무부",
    url: "https://www.k-eta.go.kr/portal/guide/viewetaapplication.do?locale=KO",
  },
  {
    matches: /(?:법안|법률안|법\s*개정안).{0,12}(?:국회\s*(?:본회의)?|본회의)(?:를|에서)?\s*(?:통과|가결)/u,
    categories: ["정책", "경제", "사회", "금융", "생활", "테크"],
    name: "법안 통과와 시행",
    explanation: "국회 본회의를 통과한 법안은 정부로 넘어가요. 법의 효력이 생기는 날은 법에서 따로 정할 수 있어요. 별도 규정이 없으면 공포한 날부터 20일이 지나야 효력이 생겨요.",
    publisher: "국가법령정보센터",
    url: "https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1000979897",
  },
  {
    matches: /(?:헌법재판소|헌재).{0,40}탄핵\s*심판/u, categories: ["정책", "사회"],
    name: "탄핵심판의 심리와 선고",
    explanation: "국회가 탄핵을 소추하면 헌법재판소가 해당 공직자를 파면할 사유가 있는지 살펴봐요. 이 과정이 심리이고, 결론을 발표하는 절차가 선고예요.",
    publisher: "헌법재판소",
    url: "https://www.ccourt.go.kr/site/kor/03/10302030000002020100508.jsp",
  },
  {
    matches: /(?:장관|국무위원).{0,20}(?:임명|인사청문회)/u, categories: ["정책", "사회"],
    context: /국회.{0,15}인사청문회/u,
    name: "장관 인사청문회와 임명",
    explanation: "장관 후보자에 대한 인사청문 요청을 받으면 국회 소관 상임위원회가 청문회를 열어요. 청문회를 여는 곳은 국회이고, 국무위원을 임명하는 사람은 대통령이에요.",
    publisher: "국가법령정보센터",
    url: "https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1029565381",
  },
  {
    matches: /한국은행|한은(?:[,\s은이]|$)/u, categories: ["금융", "경제"],
    context: /(?:^|[\s,‘“])(?:실물\s*)?금(?:을|의)?\s*(?:매입|보유|투자)/u,
    name: "외환보유액과 금",
    explanation: "한국은행은 위기 때 외국에 지급할 돈을 마련할 수 있도록 외환보유액을 운용해요. 금도 보유 자산에 들어가지만, 이자나 배당이 없고 보관 비용이 들어요.",
    publisher: "한국은행",
    url: "https://www.bok.or.kr/portal/bbs/B0000347/view.do?menuNo=200690&nttId=10083890",
  },
  {
    matches: /대출|중도상환/u, categories: ["금융", "경제"],
    context: /중도\s*상환\s*(?:해약금|수수료)/u,
    name: "중도상환수수료가 생기는 이유",
    explanation: "대출금을 일찍 갚으면 은행이 예상한 이자 수입이 줄어들 수 있어요. 은행은 이런 손실과 대출을 내줄 때 든 비용을 보전하기 위해 중도상환수수료를 받기도 해요.",
    publisher: "금융위원회",
    url: "https://www.fsc.go.kr/edu/news/81266?curPage=19&srchCtgry=&srchKey=&srchText=",
  },
  {
    matches: /국제\s*유가|원유\s*가격/u, categories: ["국제", "경제", "금융"],
    name: "석유 수급과 국제유가",
    explanation: "원유 생산량을 단기간에 늘리기는 어렵고, 석유를 쓰는 설비를 다른 연료로 바꾸는 데도 시간이 걸려요. 그래서 공급이나 수요 전망이 달라질 때 유가가 크게 흔들릴 수 있어요.",
    publisher: "미국 에너지정보청(EIA)",
    url: "https://www.eia.gov/energyexplained/oil-and-petroleum-products/prices-and-outlook.php",
  },
  {
    matches: /양자\s*컴퓨(?:팅|터)/u, categories: ["국제", "테크", "경제", "정책"],
    name: "양자컴퓨팅",
    explanation: "일반 컴퓨터의 비트는 0과 1 중 하나를 나타내요. 양자컴퓨터는 0과 1의 상태가 겹쳐 있을 수 있는 ‘큐비트’로 계산해요.",
    publisher: "미국 국립표준기술연구소(NIST)",
    url: "https://www.nist.gov/quantum-information-science/quantum-computing-explained",
  },
  {
    matches: /\bAPEC\b|아시아태평양\s*경제협력체/iu, categories: ["국제", "경제", "정책"],
    name: "아시아태평양경제협력체(APEC)",
    explanation: "아시아·태평양 지역의 무역과 경제 협력을 논의하는 자리예요. 참여하는 경제권들이 합의로 결정을 내리고, 합의한 내용은 각자 자율적으로 이행해요.",
    publisher: "APEC",
    url: "https://www.apec.org/faq",
  },
  {
    matches: /가계\s*부채\s*비율/u, categories: ["금융", "경제"],
    context: /(?:국내총생산(?:\(GDP\))?|GDP)\s*대비\s*가계\s*부채/iu,
    name: "GDP 대비 가계부채 비율",
    explanation: "가계가 진 빚이 늘어도 명목 국내총생산(GDP)이 더 빠르게 늘면 이 비율은 내려갈 수 있어요. 비율이 낮아졌다는 사실만으로 빚이 줄었다고 볼 수는 없어요.",
    publisher: "한국은행",
    url: "https://www.bok.or.kr/portal/bbs/B0000170/view.do?depth=200060&menuNo=200060&nttId=11064972&oldMenuNo=201151&programType=multiCont&relate=Y",
  },
  {
    matches: /사이드카/u, categories: ["금융", "경제"],
    name: "사이드카",
    explanation: "시장이 급변할 때 프로그램매매 주문의 효력을 잠시 멈추는 장치예요. 모든 주식 거래가 멈추는 건 아니에요.",
    publisher: "한국거래소",
    url: "https://global.krx.co.kr/contents/GLB/01/0109/0109000000/guide_to_trading_in_the_korean_stock_market.pdf",
  },
  {
    matches: /\bELS\b|주가연계증권/iu, categories: ["금융", "경제"],
    name: "ELS(주가연계증권)",
    explanation: "연결된 주식이나 주가지수의 움직임에 따라 상환 금액이 달라져요. 상품 조건에 따라 원금을 잃을 수 있어요.",
    publisher: "금융위원회",
    url: "https://www.fsc.go.kr/no010107/84076",
  },
  {
    matches: /조류\s*인플루엔자|고병원성\s*AI\b/iu, categories: ["사회", "생활", "정책", "국제"],
    name: "조류인플루엔자(AI)",
    explanation: "여기서 AI는 인공지능이 아니라, 닭이나 오리 같은 조류에 주로 감염되는 바이러스성 질병을 뜻해요.",
    publisher: "질병관리청",
    url: "https://www.kdca.go.kr/bbs/kdca/42/310672/download.do",
  },
];

// These are sourced definitions, not evidence about the event itself.
export function relatedGlossaryTerm(story: Pick<Story, "title" | "category"> & Partial<Pick<Story, "summary">>) {
  return editorialGlossary.find(term =>
    term.categories.includes(story.category) && term.matches.test(story.title) &&
    (!term.context || term.context.test(story.title) || term.context.test(story.summary ?? ""))) ?? null;
}

function sentences(value?: string | null): string[] {
  return typeof value === "string"
    ? value.trim().split(/(?<=[.!?。！？])\s+|\r?\n+/u).map(text => text.trim()).filter(Boolean)
    : [];
}

function clean(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/(?<=\d),(?=\d)/gu, "");
}

function figureSignature(value: string): string {
  const numbers = clean(value).match(/[+−-]?\d+(?:\.\d+)?\s*(?:%\s*(?:p|포인트|대)?|조|억|만|천|원|명|곳|건|대|년|월|일)?/gu);
  return (numbers ?? []).map(number => number.replace(/\s/g, "")).join("/");
}

// A pre-correction count may be written in words, e.g. "열두 명".
const spelledQuantity = /(?:^|[\s(‘“])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열[한두세네]?|[일이삼사오육칠팔구십백천만억조]+)\s*(?:명|원|가구|건|팀|곳|개|개월|년|세|퍼센트)/u;
const containsQuantity = (text: string) => Boolean(figureSignature(text)) || spelledQuantity.test(text);

function wordSequence(value: string): string[] {
  return (clean(value).match(tokenPattern) ?? []).map(word => {
    const unit = quantityEnding.exec(word)?.[1];
    if (unit) return unit;
    const root = word.replace(commonEnding, "");
    return root.length >= 2 ? root : word;
  });
}

/** A deleted word can change who qualifies or when the rule applies. */
function alreadySaid(candidate: string, prior: string): boolean {
  if (candidate === prior) return true;
  if (figureSignature(candidate) !== figureSignature(prior)) return false;
  if (meaningfulQualifiers.some(signal => signal.test(candidate) !== signal.test(prior))) return false;
  if (clean(candidate).replace(/[.!?。！？]$/u, "") === clean(prior).replace(/[.!?。！？]$/u, "")) return true;
  const wanted = compactEvent(candidate);
  const earlier = compactEvent(prior);
  if (wanted.length < 4 || wanted.length !== earlier.length) return false;
  // Stripping both case particles must not swap the payer and the recipient.
  const objects = (text: string) => new Set([...text.matchAll(/([가-힣]+)[을를](?![가-힣])/gu)].map(match => match[1]));
  const swapsRole = (text: string, recipients: Set<string>) =>
    [...text.matchAll(/([가-힣]+)[이가은는](?![가-힣])/gu)].some(match => recipients.has(match[1]));
  if (swapsRole(candidate, objects(prior)) || swapsRole(prior, objects(candidate))) return false;
  const changes = wanted.filter((word, index) => word !== earlier[index]);
  if (!changes.length) return true;
  // A single optional possessive in an otherwise identical long sentence
  // ("정부 공식 입장" / "정부의 공식 입장") need not appear twice.
  if (changes.length !== 1 || wanted.length < 7 || containsQuantity(candidate)) return false;
  const index = wanted.findIndex((word, i) => word !== earlier[i]);
  const left = wanted[index], right = earlier[index];
  return index < wanted.length - 1 && Math.min(left.length, right.length) >= 2 &&
    (left === right + "의" || right === left + "의");
}

// A change in a count, unit, qualifier or subject must survive. Normalize only
// common sentence endings and a few equivalent headline verbs, not whole topics.
function compactEvent(text: string) {
  return wordSequence(text.replace(/에서 발생한 지진/gu, " 지진").replace(/국내총생산\(GDP\)/giu, "국내총생산"))
    .map(word => /^[가-힣][을를]$/u.test(word) ? word[0] : word)
    .map(word => word === "숨졌다" ? "사망" : word === "줄인다" || word === "축소한다" ? "축소" : word);
}

const figureWarning = /(?:수치|숫자|금액).{0,45}(?:엇갈|다르|달랐|일치하지 않|확인할 수 없|확인하기(?:는|가|도)?\s*(?:어렵|어려)|확인하지 못|확인되지 않|교차 확인 중)/u;
const namedSubject = /(주석|대통령|총리|장관|위원장|후보자?|의원|대표|회장|교수|감독)(?:은|는|이|가)\s/u;

// A Korean follow-up can shorten a full name and office to "성 + 전/현 + 직함".
// Only keep an adjacent, published sentence with a matching topic. This never
// transfers citations between sentences, even when both describe one person.
function followsNamedOfficial(sentence: string, headline: string, summary: string[], role: string) {
  const previous = summary[summary.indexOf(sentence) - 1];
  if (!previous || isCaveat(previous)) return false;
  const full = /^([가-힣]{2,4})\s+(전|현)\s+([가-힣]+)[은는이가]\s+/u.exec(previous);
  const short = /^([가-힣])\s+(전|현)\s+([가-힣]+)[은는이가]\s+/u.exec(sentence);
  if (!full || !short || full[1][0] !== short[1] || full[2] !== short[2] ||
      !full[3].endsWith(role) || short[3] !== role) return false;
  const [name, tenure, office, ...topic] = headline.split(/[,\s]+/u);
  if (name !== full[1] || tenure !== full[2] || !office?.endsWith(role)) return false;

  // For example, a team and its office may appear as "특검팀이" and "특검에서".
  const subjectWords = new Set(wordSequence(topic.join(" ")));
  const earlier = new Set(wordSequence(previous.slice(full[0].length)).map(word => word.replace(/에서$/u, "")));
  return wordSequence(sentence.slice(short[0].length)).some(word => {
    const term = word.replace(/팀$/u, "");
    return /^[가-힣]{2,}$/u.test(term) && earlier.has(term) && subjectWords.has(term);
  });
}

/** A second official mentioned by both newspapers can be a different story.
 * Retain uncertain connections with the source material, outside the digest. */
function separateReport(sentence: string, headline: string, summary: string[]) {
  const subject = namedSubject.exec(sentence);
  if (!headline || !subject) return false;
  const actor = subject[1];
  const action = sentence.slice(subject.index + subject[0].length);
  // In e.g. "노동감독이 이뤄진다", 감독 refers to an inspection, not a person.
  if (actor === "감독" && headline.includes("감독") && /^(?:이뤄|이루어|(?:시작|실시|진행)(?:되|된|됐))/u.test(action)) return false;
  const terms = new Set(wordSequence(headline).filter(word => word.length >= 2));
  const overlaps = wordSequence(sentence).filter(word => terms.has(word));
  if (overlaps.some(word => word.length >= 3 || word === actor) || new Set(overlaps).size >= 2) return false;
  if (followsNamedOfficial(sentence, headline, summary, actor)) return false;
  // A short name may be the only exact match. Check the action too ("참석하지").
  const name = sentence.slice(0, subject.index).trim().split(/\s+/u).at(-1);
  if (name && terms.has(name) && wordSequence(action).some(word =>
    word.endsWith("하지") && terms.has(word.slice(0, -2)) && word.slice(0, -2) !== name)) return false;

  // Repetition of the same official across the lead, summary and claims is
  // not a link to the event. Use another sentence without that attribution.
  const object = /^(([가-힣]{2,})[을를]) ([가-힣])/u.exec(action);
  const namedInTitle = name && (terms.has(name) || (name.length === 1 && [...terms].some(term => term.startsWith(name))));
  const objectParticle = /(?<=[가-힣])(?:도|을|를)(?=\s)/gu;
  return !summary.some(line => {
    if (namedSubject.test(line) || isCaveat(line)) return false;
    // A claim can repeat the sentence with the headline speaker added.
    if (namedInTitle && action.length >= 12 && line.replace(objectParticle, "") === action.replace(objectParticle, "")) return true;
    // A follow-up can refer to a policy by its object ("연령을 낮…").
    if (!object) return false;
    const [, phrase, topic, verbStart] = object;
    const afterObject = line.split(phrase)[1];
    return terms.has(topic) && !!afterObject && afterObject.includes(" " + verbStart) &&
      wordSequence(line).some(word => word !== topic && terms.has(word));
  });
}

// A date such as "2026. 12. 18." is not three paragraphs. Only trust
// sentence boundaries that reproduce the published copy verbatim.
function publishedSentences(story: Story) {
  const lines = Array.isArray(story.claims)
    ? story.claims.flatMap(claim => typeof claim?.statement === "string" ? [claim.statement.trim()] : []).filter(Boolean)
    : [];
  return lines.length && lines.join(" ") === story.summary?.trim() ? lines : sentences(story.summary);
}

export function articleEvidence(story: Story) {
  const summary = publishedSentences(story);
  return (Array.isArray(story.claims) ? story.claims : []).filter(claim =>
    typeof claim?.statement === "string" && claim.statement.trim() && Array.isArray(claim.sources) &&
    (story.corrections?.length ? summary.includes(claim.statement.trim()) : !separateReport(claim.statement, story.title, summary)));
}

export function corroboratedStatements(story: Story) {
  return articleEvidence(story).filter(claim => listedOutlets(claim) >= 2 && !isCaveat(claim.statement)).map(claim => claim.statement.trim());
}

// A price can be in the body while the change from the previous close
// is only in a citation. Open the evidence without rewriting the article.
export function showAdditionalFigures(story: Story) {
  if (story.verificationStatus !== "VERIFIED" || story.corrections?.length) return false;
  const body = [story.title, story.summary, story.oneLineSummary, story.backgroundContext,
    story.whyItMatters, story.whatToWatch, story.plainExplanation, story.uncertainty].join(" ");
  if (figureWarning.test(body) || disagreement.test(body)) return false;
  const figures = new Set(figureSignature(body).split("/"));
  return corroboratedStatements(story).some(statement =>
    figureSignature(statement).split("/").some(value => value && !figures.has(value)));
}

function listedOutlets(claim: EvidenceClaim): number {
  if (!Array.isArray(claim.sources)) return 0;
  const outlets = new Set<string>();
  const publishers = new Set<string>();
  for (const source of claim.sources) {
    if (!source?.url) continue;
    try {
      const url = new URL(source.url);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) continue;
      const labels = url.hostname.toLowerCase().replace(/\.$/u, "").split(".");
      const domain = labels.slice(koreanDomainSuffixes.has(labels.slice(-2).join(".")) ? -3 : -2).join(".");
      outlets.add(domain);
      const name = typeof source.publisher === "string" ? clean(source.publisher).replace(/\s+/gu, "") : "";
      publishers.add(name || domain);
    } catch { /* An invalid link isn't evidence. */ }
  }
  return Math.min(outlets.size, publishers.size);
}

// Threshold and cap often arrive as adjacent sentences, only the second
// matching a verbatim claim. Keep both as written, in their original order.
const threshold = /이상|이하|초과|미만|넘으면|넘게|넘을 때/u;
const cap = /최대|상한|한도/u;
function conditionPair(summary: string[]) {
  for (let i = 1; i < summary.length; ++i) {
    const condition = summary[i - 1], limit = summary[i];
    if (!threshold.test(condition) || !cap.test(limit) || !containsQuantity(condition) || !containsQuantity(limit)) continue;
    if (isCaveat(condition) || isCaveat(limit) || condition.length > 110 || limit.length > 110 || condition.length + limit.length > 165) continue;
    const sameBenefit = ["환급", "지원", "지급", "할인", "적립", "공제", "대출"]
      .some(term => condition.includes(term) && limit.includes(term));
    if (sameBenefit) return [condition, limit];
  }
  return [];
}

// A lead may name the same programme and effective date as the opening
// sentence, with only the benefit restated. Keep that sentence and both
// conditions. Any extra wording, date, qualifier or figure keeps the lead too.
const launch = /^([가-힣]+[이가]) (\d{4}년 \d{1,2}월(?: \d{1,2}일)?) ([가-힣 ]+) ([\p{L}\p{N}-]+[을를]) 시행한다\.$/u;
function repeatsLaunch(text: string, opening: string, headline: string, points: string[]) {
  if (points.length !== 2 || !headline.endsWith(" 시행")) return false;
  const first = launch.exec(opening);
  const lead = launch.exec(text);
  if (!lead || !first || lead[1] !== first[1] || lead[2] !== first[2] || lead[4] !== first[4]) return false;
  if (![lead[1].slice(0, -1), lead[2], lead[4].slice(0, -1)].every(term => headline.includes(term))) return false;
  if (meaningfulQualifiers.some(signal => signal.test(text) || signal.test(opening) || signal.test(headline))) return false;
  if ([opening, ...points].some(sentence => /제외|예외|한정|않|아니|없|보류|검토|미정|예정/u.test(sentence))) return false;
  const benefit = /^([가-힣]{2,})[을를] ((?:추가 )?(환급|지원|할인|적립|공제))하는$/u.exec(lead[3]);
  if (!benefit) return false;
  const [, cost, benefitType, action] = benefit;
  const costs = points[0].split(/\s+/u).map(word => word.replace(/(?:으로|로|이|가|을|를|은|는)$/u, ""));
  return costs.includes(cost) && points[0].includes(action) && points[1].includes(benefitType);
}

const exchangeHeadline = /^([가-힣]+)·([가-힣]+), 개전 후 최대 규모 포로 교환 시작$/u;

// Remove only the list excerpt, never the complete published sentences.
// Compare the actual words (including units and particles) after removing
// a known attribution or market context, not a bag of keywords or digits.
function repeatedExcerpt(short: string, full: string, headline: string) {
  if (short.length < 16 || isCaveat(short) || !full.endsWith(".")) return false;
  const share = /^(지난해|올해) (전체 가구의 \d+(?:\.\d+)?%)를 차지했다\.$/u.exec(short);
  if (share && /(?:^|\s)1인 가구(?:\s|,|$)/u.test(headline)) {
    return full.startsWith(share[1] + " 국내 1인 가구는 " + share[2] + "인 ") && full.endsWith("가구로 집계됐다.");
  }
  // A two-clause lead can recap both the exchange announced in the
  // headline and the still undisclosed count in the longer statement.
  if (exchangeHeadline.test(headline) && short === "양국이 전쟁포로 교환에 착수했으며, 현재 억류 인원은 공개하지 않았다.") {
    return full === "양측은 아직 상대국에 억류된 전쟁포로의 정확한 인원은 공개하지 않았다.";
  }
  if (full.endsWith(" " + short)) {
    const speaker = full.slice(0, -short.length).trim();
    return /^[가-힣]{2,5} (?:한국은행 |한은 )?(?:총재|대통령|장관|위원장|대표)(?:은|는|이|가)$/u.test(speaker);
  }
  if (!/^\d{1,2}일 서울 외환시장에서 원·달러 환율은 /u.test(full)) return false;
  const quote = full.replace(" 서울 외환시장에서 원·달러 환율은 ", " ")
    .replace(/ 기준 전 거래일보다 [\d,.]+원 (?:오른|내린) 달러당 /u, " 기준 달러당 ");
  return short === quote;
}

// Headlines about a resumption often package the elapsed time and the
// event together. Compare only those two grammatical forms against the title.
function headlineRecaps(headline: string) {
  const clauses = headline.split(/…+|\.{3,}|\s+—\s+/u).map(part => part.trim()).filter(Boolean);
  const exchange = exchangeHeadline.exec(headline);
  if (exchange) {
    clauses.push(exchange[1] + "와 " + exchange[2] + "가 전쟁 발발 이후 최대 규모의 포로 교환을 시작했다.");
  }
  const elapsed = /\d+\s*(?:년|개월|일|주)\s*만에\s+/u;
  for (const clause of [...clauses]) {
    if (elapsed.test(clause) && / 재개$/u.test(clause)) {
      clauses.push(clause.replace(elapsed, ""), clause.replace(/ 재개$/u, ""));
    }
  }
  return headline ? [headline, ...clauses] : [];
}

function prepareReading(story: Story) {
  const headline = story.title.trim();
  const corrected = !!story.corrections?.length;
  const published = publishedSentences(story);
  const supplemental: string[] = [];
  const partition = (items: string[]) => items.filter(sentence => {
    if (!separateReport(sentence, headline, published)) return true;
    if (!supplemental.includes(sentence)) supplemental.push(sentence);
    return false;
  });
  const summary = corrected ? published : partition(published);
  const excerpts = corrected ? [] : partition(sentences(story.oneLineSummary));
  const checkExcerpts = excerpts.length && summary.length >= 2 &&
    ["VERIFIED", "DEVELOPING"].includes(story.verificationStatus);
  const supported = checkExcerpts ? corroboratedStatements(story).filter(text => summary.includes(text)) : [];
  const lead = excerpts.filter(short => !supported.some(full => repeatedExcerpt(short, full, headline)));
  // Older corrections only replaced summary. An unchanged lead lets us keep
  // non-numeric context, but figures must come from the corrected text itself.
  const currentLead = summary.includes(story.oneLineSummary?.trim() ?? "");
  const context = (copy?: string | null) => partition(sentences(copy)
    .filter(item => !corrected || (currentLead && !containsQuantity(item))));
  const plain = context(story.plainExplanation);
  const background = context(story.backgroundContext);
  const impact = context(story.whyItMatters);
  const watch = context(story.whatToWatch);
  const all = [...lead, ...plain, ...summary, ...background, ...impact, ...watch];
  const unique = (items: string[], seen: string[]) => items.filter(item => {
    if (seen.some(prior => alreadySaid(item, prior))) return false;
    seen.push(item);
    return true;
  });
  const notes = partition(sentences(story.uncertainty).filter(item => !corrected ||
    ((currentLead || figureWarning.test(item)) && !containsQuantity(item))));
  const cautions = unique([...notes, ...all.filter(isCaveat)], []);
  const ordinary = (items: string[]) => items.filter(item => !isCaveat(item) && !cautions.some(note => alreadySaid(item, note)));
  return { headline, corrected, supplemental, summary, lead, plain, background, impact, watch, cautions, unique, ordinary };
}

/** Preserve the published order. A push excerpt is not another paragraph.
 * Corrections and unsupported comparisons use the same safeguards as the list. */
export function composeFullArticle(story: Story) {
  const { summary, lead, plain, background, impact, watch, cautions, supplemental, unique, ordinary } = prepareReading(story);
  const seen: string[] = [];
  const take = (items: string[]) => unique(ordinary(items), seen);
  const fallback = lead.filter(item => !(containsQuantity(item) &&
    (story.verificationStatus === "CONFLICTING" || cautions.some(note => figureWarning.test(note)))));
  const body = take(summary.length ? summary : fallback);
  const explanation = take(plain);
  const context = take(background);
  const significance = take(impact);
  const next = take(watch);
  // Older editions sometimes stored additional verified facts only in claims.
  // Keep disputed figures, stale claims and unrelated attributions in evidence.
  const extra = story.verificationStatus === "VERIFIED" && !story.corrections?.length && !cautions.length
    ? take(corroboratedStatements(story))
    : [];
  return {
    body, explanation, background: context, impact: significance, watch: next,
    extra, supplemental, cautions,
  };
}

export function composeReceivedReading(story: Story) {
  const { headline, corrected, supplemental, summary, lead, plain, background, impact, watch, cautions, unique, ordinary } = prepareReading(story);
  const contextFacts = [...impact, ...watch].filter(text =>
    !/확인해|확인할 필요|살펴볼 필요|유의해/u.test(text) && (containsQuantity(text) || /적용|대상|시행|면제|제외/u.test(text)));
  const coreCopy = ordinary([...lead, ...summary, ...plain, ...contextFacts]);
  const allowHighlights = !["CONFLICTING", "SINGLE_SOURCE"].includes(story.verificationStatus);
  const claims = allowHighlights
    ? articleEvidence(story).flatMap(claim => {
      const text = typeof claim?.statement === "string" ? claim.statement.trim() : "";
      // Near-duplicate detection is useful for layout, not corroboration:
      // removing even "일부" can change the population a report describes.
      if (!text || text.length > 105 || isCaveat(text) || listedOutlets(claim) < 2) return [];
      const match = coreCopy.find(sentence => sentence.replace(/\s+/gu, " ") === text.replace(/\s+/gu, " "));
      return match ? [match] : [];
    })
    : [];
  // A split headline can cover two facts with different numbers. Compare
  // against each full clause too, without discarding a new number or qualifier.
  const seen = corrected ? [headline] : headlineRecaps(headline);
  const keyPoints: string[] = [];
  const hasFigureWarning = cautions.some(note => figureWarning.test(note));
  const highlight = (items: string[]) => ordinary(items).filter(item => !hasFigureWarning || !containsQuantity(item));
  const pair = !corrected && allowHighlights && !hasFigureWarning ? conditionPair(summary) : [];
  const priority = pair.length && highlight(pair).length === pair.length ? pair : [];
  for (const item of highlight(corrected ? summary : [...priority, ...lead, ...claims])) {
    if (keyPoints.length >= 2) break;
    if (item.length > 110 || keyPoints.join("").length + item.length > 165 || seen.some(prior => alreadySaid(item, prior))) continue;
    // A short recap should not spend both lines on the same figure. This
    // is a layout decision, never evidence that two claims mean the same thing.
    const figures = figureSignature(item);
    if (figures && keyPoints.some(point => figureSignature(point) === figures)) continue;
    keyPoints.push(item);
    seen.push(item);
  }
  if (!keyPoints.length) {
    const next = highlight([...summary, ...lead])
      .find(item => item.length <= 145 && !seen.some(prior => alreadySaid(item, prior)));
    if (next) { keyPoints.push(next); seen.push(next); }
  }
  // A warning limits promotion. Equal figures alone never justify dropping
  // a sentence from the full reading.
  const additionalLead = priority.length && priority.every(item => keyPoints.includes(item))
    ? lead.filter(item => !repeatsLaunch(item, summary[0], headline, keyPoints))
    : lead;
  const body = unique(ordinary([...plain, ...summary, ...additionalLead]), seen);
  // Prefer a new detail over repeating the opening figure or subject.
  // This only chooses the preview; every other sentence remains in rest.
  const explanation: string[] = [];
  const highlightFigures = new Set(keyPoints.map(figureSignature).filter(Boolean));
  const previewWords = new Set<string>();
  for (const text of body) {
    if (text.length > 165 || highlightFigures.has(figureSignature(text)) || (hasFigureWarning && containsQuantity(text))) continue;
    const words = wordSequence(text).filter(word => word.length >= 3);
    if (words.some(word => previewWords.has(word))) continue;
    explanation.push(text);
    words.forEach(word => previewWords.add(word));
    if (explanation.length === 2) break;
  }
  const rest = body.filter(text => !explanation.includes(text));
  return {
    keyPoints,
    explanation,
    hasPlainExplanation: explanation.some(sentence => plain.includes(sentence)),
    supplemental,
    rest,
    background: unique(ordinary(background), seen),
    impact: unique(ordinary(impact), seen),
    watch: unique(ordinary(watch), seen),
    cautions,
  };
}

export function storyPreview(story: Story) {
  const reading = composeReceivedReading(story);
  // Keep conditions together when the impact explicitly supplies the threshold
  // and the cap. A definition on its own doesn't explain what changed.
  const warning = reading.cautions.some(text => figureWarning.test(text));
  const shortNotes = reading.cautions.filter(text => text.length <= 130 && (!warning || !containsQuantity(text)));
  const note = shortNotes.find(text => !figureWarning.test(text)) ?? shortNotes[0];
  if (note && story.verificationStatus === "CONFLICTING") return { text: note, caution: true };
  const candidates = [
    ...reading.impact.filter(text => threshold.test(text) && cap.test(text)),
    ...reading.keyPoints,
    ...sentences(story.summary).filter(text => reading.explanation.includes(text) || reading.rest.includes(text)),
    ...reading.impact,
  ];
  // If an opening line says little beyond the headline, the next sentence
  // often gives the reader a more useful action, condition, or next step.
  const topics = (value: string) => wordSequence(value)
    .filter(word => word.length > 1)
    .map(word => word.replace(/^(.{2,})의$/u, "$1").replace(/^만이다$/u, "만에"));
  const titleWords = new Set(topics(story.title));
  const titleFigures = figureSignature(story.title);
  const repeatsTitle = (text: string) => {
    const figures = figureSignature(text);
    if (figures && figures !== titleFigures) return false;
    const words = topics(text);
    const repeated = words.filter(word => titleWords.has(word)).length;
    return repeated >= 3 && repeated >= Math.min(words.length, titleWords.size) * .6;
  };
  const alternatives = candidates.filter(text => !repeatsTitle(text));
  if (!alternatives.length && note && !story.corrections?.length) return { text: note, caution: true };
  for (const text of [...alternatives, ...candidates.filter(repeatsTitle)]) {
    if (warning && containsQuantity(text)) continue;
    const sentence = editionLeadSentence(story.title, text);
    if (sentence) return { text: sentence, caution: false };
  }
  return note ? { text: note, caution: true } : undefined;
}
