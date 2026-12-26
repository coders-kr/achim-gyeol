import type { Story } from "./briefing";

export function explainHeadline(story: Story) {
  if (story.corrections?.length || story.verificationStatus === "CONFLICTING") return null;
  if (/후보자/u.test(story.summary) && /정부의? 공식 입장이 아니라고/u.test(story.summary)) return {
    heading: "후보자 발언은 어떻게 읽으면 될까요?",
    text: "후보자가 어떤 견해를 정부의 공식 입장으로 볼 수 없다고 설명했어요. 이 말만으로 정부가 그 반대 입장을 채택했다고 해석할 수는 없어요.",
  };
  if (/교통|버스/u.test(story.title) && /전액 환급하는 방식(?:으로 지원한다|이다)(?:[.。]|$)/u.test(story.summary) &&
      !/오보|사실무근|철회|부인|폐기|정정|취소|사실과 달/u.test(story.summary)) return {
    heading: "전액 환급이면 탈 때도 무료인가요?",
    text: "환급은 먼저 낸 요금을 돌려받는다는 뜻이에요. ‘전액’은 지원 대상인 요금 전체를 가리켜요. 어떤 교통수단과 이용자가 대상인지 함께 살펴보세요.",
  };
  if (["VERIFIED", "DEVELOPING"].includes(story.verificationStatus)) {
    const { title, summary } = story;
    // Clarify the scope of a published phrase. These notes never estimate
    // a missing value or assume an outcome beyond the reported action.
    if (/기온.*전망/u.test(title) && /눈이 내릴 전망/u.test(summary) && /예보/u.test(summary)) return {
      heading: "이 지역에 실제로 눈이 내렸나요?",
      text: "‘전망’은 보도 당시의 예보예요. 어느 곳에 눈이 얼마나 내렸는지는 이후 관측한 기록을 봐야 알 수 있어요.",
    };
    if (/한미 정상회담.*후속 대응/u.test(title) && /대미 현안 회의/u.test(summary) && /후속 대응을 논의/u.test(summary)) return {
      heading: "두 회의는 어떻게 다른가요?",
      text: "정상회담은 두 나라 정상이 만난 자리예요. 현안 회의는 회담이 끝난 뒤 우리 정부가 대응 방향을 검토한 자리예요. 후속 논의만으로 두 나라가 합의했다고 볼 수는 없어요.",
    };
    if (/휴전/u.test(title) && /휴전에 들어갔다/u.test(summary) && /휴전 직전까지/u.test(summary)) return {
      heading: "공격은 언제 있었나요?",
      text: "‘휴전 직전’은 휴전이 시작되기 전을 가리켜요. 이때 공격이 있었다는 보도만으로 휴전에 들어간 뒤에도 공격이 이어졌다고 볼 수는 없어요.",
    };
    if (/소비자심리지수/u.test(title) && /개월 만에 최저/u.test(summary) && /달째 하락/u.test(summary)) return {
      heading: "‘최저’와 ‘하락’의 기간이 왜 다를까요?",
      text: "‘몇 개월 만에 최저’는 이번 지수를 이전 값들과 비교한 결과예요. ‘몇 달째 하락’은 전월보다 낮아진 달이 얼마나 연속해서 이어졌는지를 말해요.",
    };
    if (/의혹.*조사/u.test(title) && /의혹으로.*조사받았다/u.test(summary) && /피의자로 출석/u.test(summary)) return {
      heading: "이번에 확인된 건 어디까지인가요?",
      text: "이 보도는 의혹을 조사하는 단계에서 나온 소식이에요. 조사에 얼마나 오래 응했는지가 의혹이 사실인지를 말해 주지는 않아요.",
    };
    if (/일몰법/u.test(title) && /일몰법안.*연내 처리가 불투명/u.test(summary) && /앞서.*개정안을 처리/u.test(summary)) return {
      heading: "‘연내 처리’는 어떤 뜻인가요?",
      text: "기사에서 말한 연내는 보도가 나온 해의 말까지예요. 한 개정안을 처리한 것과 나머지 법안을 그때까지 처리할 수 있을지는 별개의 문제예요.",
    };
    if (/포로 교환/u.test(title) && /개전 이후.{0,30}귀환한 포로/u.test(summary)) return {
      heading: "귀환한 포로 수는 언제부터 센 건가요?",
      text: "‘개전 이후’는 전쟁이 시작된 때부터라는 뜻이에요. 그동안 돌아온 사람을 모두 합친 수와 이번 교환으로 돌아오는 인원을 구분해서 읽어야 해요.",
    };
    if (/수능/u.test(title) && /절대평가/u.test(title) && /서·?논술형/u.test(title) && /검토/u.test(title) && /도입하는 방안을 검토하고 있다\./u.test(summary)) return {
      heading: "절대평가와 서·논술형은 어떻게 다른가요?",
      text: "절대평가는 미리 정한 기준에 따라 성적을 매기는 방식이에요. 서·논술형은 수험생이 답이나 생각을 글로 써내는 문제 형식이에요. 기사에서는 두 가지를 검토 중이라고 설명해요.",
    };
    if (/EU 회원국/u.test(title) && /승인/u.test(title) &&
        /EU 집행위원회의 최종 채택 절차가 완료되면 .{1,24}사용할 수 있다\./u.test(summary)) return {
      heading: "회원국 승인만으로 바로 쓸 수 있나요?",
      text: "이 기사에서 회원국이 승인한 단계와 EU 집행위원회가 최종 채택하는 단계를 구분해 보세요. 모든 회원국에서 쓸 수 있다는 설명에는 최종 채택을 마쳐야 한다는 조건이 붙어요.",
    };
    if (/이자 감면/u.test(title) && /초과 대출이자 상당액을 원금에서 감면한다\./u.test(summary)) return {
      heading: "이자를 기준으로 계산하는데 왜 원금이 줄어드나요?",
      text: "기준을 넘는 이자를 바탕으로 지원액을 계산하고, 그 금액만큼 갚을 원금을 줄여 주는 방식이에요. 실제로 얼마가 줄어드는지는 대출별 지원 요건과 감면 한도, 적용 기간에 따라 달라져요.",
    };
    if (/전월세/u.test(title) && /전월세 가격도 지난해보다 가파르게 상승했다\./u.test(summary)) return {
      heading: "‘가파르게 올랐다’는 말로 상승 폭을 알 수 있나요?",
      text: "지난해와 비교해 가격이 오르는 속도가 빨라졌다는 뜻이에요. 얼마나 더 올랐는지 비교하려면 두 해의 같은 기간 상승률을 함께 봐야 해요.",
    };
  }
  const lowerBound = story.title.match(/최소\s*[\d,]+(?:만\s*[\d,]*)?명(?=\s*(?:사망|부상|실종|대피))/u)?.[0];
  if (lowerBound) return {
    heading: "‘최소’는 어떤 뜻인가요?",
    text: `‘${lowerBound}’은 보도 당시 적어도 그만큼의 인원이 파악됐다는 뜻이에요. 이후 집계에 따라 숫자가 달라질 수 있어요.`,
  };
  if (/최저치.*반등/u.test(story.title)) return {
    heading: "반등하면 예전 가격을 회복한 건가요?",
    text: "반등은 내려가던 값이 다시 올랐다는 뜻이에요. 이 표현만으로는 내려가기 전 수준까지 회복했는지 알 수 없어요.",
  };
  return null;
}

// Deliberately support only a single, explicit monthly excess reimbursement.
// Never infer a percentage, eligibility or the total payment across programs.
function won(amount: string) {
  const parts = amount.replace(/\s+/gu, "").match(/^(?:([1-9]\d?)만(\d{1,4})?|([1-9]\d{0,5}))원$/u);
  if (!parts) return null;
  return Number(parts[1] ?? 0) * 10000 + Number(parts[2] ?? parts[3] ?? 0);
}

export function transitExample(story: Story, corroborated: string[]) {
  if (story.verificationStatus !== "VERIFIED" || story.corrections?.length || !/교통/u.test(story.title)) return null;
  if (/철회|보류|검토|협의|제안|조건부|차등|소득별|일부만|제외|비율|%|미정|취소|폐기|정정|부인|잠정|사실무근|오보|틀렸|사실과 달|중단|무산|제한적|않는|아니다|엇갈|다르|불일치/u
    .test([story.title, story.summary, story.uncertainty, story.plainExplanation, story.whyItMatters, ...(story.claims ?? []).map(claim => claim?.statement), ...corroborated].join(" "))) return null;
  const amounts = story.summary.match(/[\d만][\d만 ]*원/gu);
  if (amounts?.length !== 2) return null;
  const floor = story.summary.match(/(?:한 달|월) 대중교통비[로가] ([\d만 ]+원)을 넘게 쓰면 초과 이용액을 환급받을 수 있다\./u)?.[1];
  const cap = story.summary.match(/추가 환급액은 월 최대 ([\d만 ]+원)이다\./u)?.[1];
  if (!floor || !cap) return null;
  const conditions = corroborated.filter(line => line.includes("월 대중교통비가 " + floor + "을 넘으면 초과 이용액을 환급한다."));
  const limits = corroborated.filter(line => line === "추가 환급액은 월 최대 " + cap + "이다.");
  if (conditions.length !== 1 || limits.length !== 1) return null;
  const threshold = won(floor), maximum = won(cap);
  if (!threshold || !maximum || maximum % 2 !== 0) return null;
  return [0, maximum / 2, maximum * 1.5].map(excess => ({
    spending: threshold + excess, excess, refund: Math.min(excess, maximum),
  }));
}
