"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { SiteFooter, SiteHeader, NotificationLink } from "@/components/SiteChrome";
import { ReportIssue } from "@/components/ReportIssue";
import type { Briefing, Story } from "@/lib/briefing";
import { confirmationLabel, editionSourceCount, newsPhotoUrl, validEditionDate } from "@/lib/daily-letter";
import { coreStories, coverageDate, formatIssueDate, issueNotice, nextAlertLabel, storyHref } from "@/lib/edition";
import { useReceivedEdition } from "@/lib/use-received-edition";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function useKoreaSchedule() {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      setNow(new Date());
      timer = window.setTimeout(sync, 60_000 - Date.now() % 60_000);
    }
    sync();
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return now;
}

export function BriefingApp() {
  const { result, retry } = useReceivedEdition();
  const now = useKoreaSchedule();
  const edition = result.data?.productionReady && result.data.briefingDate && validEditionDate(result.data.briefingDate)
    ? result.data : undefined;
  const date = edition?.briefingDate;
  const loading = result.state === "loading";
  const unavailable = result.state === "error" || result.state === "invalid";
  const coverage = date && (edition?.coverageDate && validEditionDate(edition.coverageDate) ? edition.coverageDate : coverageDate(date));
  const notice = date && now ? issueNotice(date, now) : "";

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = ["ios-guide", "subscribe"].find(key => params.get(key) === "1");
    if (flag) window.location.replace(base + "/preferences/?" + flag + "=1#notifications");
  }, []);

  return <div className="morning">
    <a className="morning-skip" href="#archive">주요 뉴스로 건너뛰기</a>
    <SiteHeader />
    <main>
      <div className="issue-mast" id="top" style={{ "--morning-horizon": "url(" + base + "/received-horizon.svg)" } as CSSProperties}>
        <div>
          <h1>{date ? <><time dateTime={date}>{formatIssueDate(date)}</time><small>발행</small></> : loading ? "아침결 뉴스를 불러오는 중" : "최근 발행 뉴스"}</h1>
          <p className="issue-coverage">{date && coverage && <time dateTime={coverage}>
            {coverage.slice(0, 4) === date.slice(0, 4) ? formatIssueDate(coverage).slice(6, -4) : formatIssueDate(coverage).slice(0, -4)} 보도 기준
          </time>}</p>
          <p className="issue-slot">다음 정기 알림 <strong>{now ? nextAlertLabel(now) : "평일 오전 7시 30분"}</strong> <span>한국 시간</span></p>
        </div>
      </div>
      <section className="front-edition" id="archive" aria-labelledby="edition-heading" tabIndex={-1} aria-busy={loading}>
        <div className="edition-rule">
          <h2 id="edition-heading">주요 뉴스</h2>
          {loading ? <span aria-hidden="true">&nbsp;</span> : edition && date && <span>{result.state === "cached" ? "이 기기에 저장된 발행본" : notice}</span>}
        </div>
        {result.state === "cached" && <p className="edition-retry" role="status">최신 발행 여부를 확인하지 못했어요. <button onClick={retry}>다시 확인</button></p>}
        {loading ? <div className="issue-placeholder" role="status">기사를 불러오고 있어요.</div>
          : edition && date && edition.stories.length > 0
            ? <NewsFront briefing={edition} date={date} />
            : <div className="issue-problem" role={unavailable ? "alert" : "status"}>
              <h3>{unavailable ? "뉴스를 불러오지 못했어요." : "아직 읽을 수 있는 기사가 없어요."}</h3>
              <p>{unavailable ? "연결을 확인한 뒤 다시 시도해 주세요." : "편집을 마친 기사가 발행되면 여기에 표시됩니다."}</p>
              <button type="button" onClick={retry}>다시 시도</button>
              <Link href="/archive/" prefetch={false}>지난 뉴스 보기</Link>
            </div>}
      </section>
      <section id="how-it-works" className="morning-reminder">
        <div>
          <h2>평일 아침 7시 30분에 받아보세요</h2>
          <p>알림을 누르면 그날 발행한 뉴스가 열립니다. 주말에는 알림을 보내지 않아요.</p>
        </div>
        <NotificationLink className="morning-cta" />
      </section>
      <section className="morning-guidance" aria-label="이용 안내">
        <div>
          <h2>아침결의 편집 원칙</h2>
          <p>전날 보도에서 생활에 미치는 영향과 시급성을 살펴 주요 뉴스를 고릅니다. 출처가 많은 순서와는 다를 수 있어요.</p>
          <p>문장의 근거와 관련 보도를 구분하고, 추가로 확인할 부분과 정정한 내용을 기사에 남깁니다.</p>
          <Link href="/trust/" prefetch={false}>서비스 원칙 보기 <ChevronRight size={17} aria-hidden="true" /></Link>
          {edition && <ReportIssue key={edition.id} stories={edition.stories} />}
        </div>
        <div>
          <h2>자주 묻는 질문</h2>
          <details><summary>지난 기사도 찾을 수 있나요?</summary>
            <p>지난 뉴스에서 기사 제목을 검색하거나 발행일과 분야를 선택하세요.</p>
            <Link href="/archive/" prefetch={false}>지난 뉴스 검색 <ChevronRight size={17} aria-hidden="true" /></Link>
          </details>
          <details><summary>알림은 무료인가요?</summary><p>회원가입이나 결제 없이 이 기기에서 받을 수 있습니다. 기기별로 등록하고 언제든 해지할 수 있어요.</p></details>
          <details><summary>아이폰에서 알림을 받으려면요?</summary><p>Safari에서 홈 화면에 아침결을 추가한 뒤, 추가한 아이콘으로 열어 알림을 허용하세요.</p>
            <Link href="/preferences/?ios-guide=1#notifications" prefetch={false}>설치 방법 보기 <ChevronRight size={17} aria-hidden="true"/></Link>
          </details>
          <details><summary>기사에 오류가 있으면 어떻게 하나요?</summary><p>기사 안의 ‘오류 신고’에서 문제가 된 문장을 알려주세요. 신고를 저장하면 접수 안내가 표시됩니다.</p></details>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>;
}

function NewsFront({ briefing, date }: { briefing: Briefing; date: string }) {
  const stories = coreStories(briefing);
  return <>
    {!stories.length ? <p className="edition-retry">추가 확인이 필요한 뉴스는 전체 목록에서 확인할 수 있어요.</p> :
      <ol className="issue-leads" data-count={stories.length}>
        {stories.map((story, index) => <li key={story.id}>
          <FrontStory story={story} date={date} index={index} />
        </li>)}
      </ol>}
    <Link className="all-news-link" prefetch={false} href={"/briefing/?date=" + date}>
      전체 뉴스 읽기 <span>{briefing.stories.length}건</span><ArrowRight size={19} aria-hidden="true"/>
    </Link>
  </>;
}

function FrontStory({ story, date, index }: { story: Story; date: string; index: number }) {
  const [failed, setFailed] = useState(false);
  const photo = failed ? null : newsPhotoUrl(story.imageUrl);
  const count = editionSourceCount(story);
  const status = confirmationLabel(story);
  const caution = story.uncertainty?.trim();
  const focus = !status && caution && caution.length <= 130 ? caution
    : !status && story.summary !== story.title ? story.summary : "";
  const publisher = story.imagePublisher?.trim();
  return <article>
    <Link href={storyHref(date, story.id)} prefetch={false} className="front-story">
      <div className="front-copy">
        <div className="front-category">
          <span aria-hidden="true">0{index + 1}</span>{story.category}
          {status && <span className="front-caution">{status}</span>}
        </div>
        <h3>{story.title}</h3>
        {!index && focus && <p className="front-summary">{focus === caution && <strong>확인할 점 </strong>}{focus}</p>}
        <p className="front-credit">
          {photo && publisher ? <>사진 {publisher}{count > 0 && <span>출처 {count}곳</span>}</>
            : <>{story.sources[0]?.publisher}{count > 1 && " 외 " + (count - 1) + "곳"}</>}
        </p>
      </div>
      {photo && <figure>
        <Image unoptimized src={photo} alt="" width={420} height={252}
          loading="eager" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      </figure>}
    </Link>
  </article>;
}
