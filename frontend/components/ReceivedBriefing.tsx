"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Bell, CalendarDays, Mail, RefreshCw, Share2, ThumbsDown, ThumbsUp } from "lucide-react";
import type { Briefing, Story, StoryInterest } from "@/lib/briefing";
import { confirmationLabel, defaultEditionView, filterEditionStories, fragmentStoryId, koreaToday, readingOrder, readingSettings, safeNewsUrl, validEditionDate, type EditionView } from "@/lib/daily-letter";
import { ArticleBody } from "./ArticleBody";
import { readReceivedStorage, receivedApiBase, receivedDeviceHeaders, useReceivedEdition, writeReceivedStorage, type ReceivedEditionResult } from "@/lib/use-received-edition";
import { restoreRow } from "@/lib/restore-row";
import { coreStories, coverageDate, formatIssueDate, issueNotice, type ReaderMode } from "@/lib/edition";
import { useStoryMetadata } from "@/lib/use-story-metadata";
import { ReportIssue } from "./ReportIssue";
import { useNotificationStatus } from "./PushControls";
import { NewsEditionIndex, contentsId, linkTo, rowId } from "./NewsEditionIndex";
import actions from "./DailyBriefingLetter.module.css";
import { ArticleNavigation, visitArticleSection } from "./ArticleNavigation";
import { SourceSentences, SourcePublication, SourceRole, citedLinks } from "./StoryNotes";
import styles from "./ReceivedBriefing.module.css";

const fontKey = "achim-gyeol-reader-font";
const fontOptions = [
  ["small", "작게"], ["normal", "기본"], ["large", "크게"],
] as const;
type FontSize = (typeof fontOptions)[number][0];

export function ReceivedBriefing({ mode = "delivery" }: { mode?: ReaderMode }) {
  const delivery = mode === "delivery";
  const notification = useNotificationStatus();
  const settings = notification === "active" ? "알림 관리" : notification === "inactive" ? "무료 알림 받기" : "알림 설정";
  const { date, fragment, result, retry } = useReceivedEdition();
  const data = result.data;
  const isReadable = (result.state === "ready" || result.state === "cached") && data;
  const retryFromStatus = useRef(false);
  useEffect(() => {
    if (!isReadable || !retryFromStatus.current) return;
    retryFromStatus.current = false;
    if (document.activeElement === document.body) document.getElementById("received-edition-title")?.focus();
  }, [isReadable]);
  const activeStoryId = fragmentStoryId(fragment);
  const reading = !!data?.stories.some(item => item.id === activeStoryId);
  const showLatest = !date && result.state === "ready" && !!data?.productionReady
    && !!data.briefingDate && data.briefingDate < koreaToday();
  const notice = result.state === "cached"
    ? (delivery ? "최신 내용을 확인하지 못해 이 기기에 저장된 뉴스레터를 보여드려요." : "연결이 원활하지 않아 이 기기에 저장된 " + data?.dateLabel + " 뉴스를 보여드려요.")
    : data && !data.productionReady ? "최종 발행본이 아니에요. 공개된 기사만 모았어요."
    : showLatest && data.briefingDate ? issueNotice(data.briefingDate)
    : "";

  return <main className={styles.surface}>
    <div className={styles.sheet} data-reading={reading}>
      <a className={actions.skip} href="#reader-content" onClick={event => {
        event.preventDefault();
        document.getElementById("reader-content")?.focus();
      }}>뉴스 본문으로 바로가기</a>
      <header className={styles.masthead}>
        <Link href="/" className={styles.brand} aria-label="아침결 홈" prefetch={false}>
          <i className={styles.brandMark} aria-hidden="true"><Mail size={15} strokeWidth={2.4} /></i>
          <span>아침결</span>
        </Link>
        <nav className={styles.mastheadLinks} aria-label="브리핑 바로가기">
          <Link href="/archive" prefetch={false}><CalendarDays size={16} aria-hidden="true" />지난 뉴스</Link>
          <Link href="/preferences/#notifications" prefetch={false}><Bell size={16} aria-hidden="true" />{settings}</Link>
        </nav>
      </header>
      <div id="reader-content" className={styles.readerContent} tabIndex={-1}>
      {isReadable ? <>
        {notice && <div className={styles.notice} role="status">
          {notice}
          {(result.state === "cached" || showLatest) && <button className={actions.retry} type="button" onClick={retry}>새로 확인</button>}
        </div>}
        <ReceivedEdition key={data.id} mode={mode} briefing={data} fragment={fragment} showLatest={showLatest}
          publicEdition={result.state !== "cached" && data.productionReady === true}
          report={result.state === "ready" && data.productionReady === true && data.briefingDate === koreaToday()} />
      </> : <ReceivedEditionStatus mode={mode} state={result.state} date={date || (result.state === "empty" ? result.data.briefingDate ?? null : null)}
        onRetry={() => { retryFromStatus.current = true; retry(); }} />}
      </div>
      {!delivery && <form className={actions.dateForm} method="get" action={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/briefing/"}>
        <label htmlFor="edition-date">날짜별 뉴스</label>
        <input key={date} id="edition-date" name="date" type="date" required defaultValue={date || data?.briefingDate}
          max={date !== null ? koreaToday() : undefined} />
        <button type="submit">읽기</button>
      </form>}
      <footer className={styles.sheetFooter}>
        <Link href="/" prefetch={false}>홈으로</Link>
        <nav aria-label="뉴스레터 안내">
          <Link href="/trust" prefetch={false}>서비스 원칙</Link>
          <Link href="/privacy" prefetch={false}>개인정보처리방침</Link>
        </nav>
      </footer>
    </div>
  </main>;
}

export function ReceivedEditionStatus({ state, date, onRetry, heading: Heading = "h1", mode = "delivery" }: {
  state: ReceivedEditionResult["state"]; date: string | null; onRetry: () => void; heading?: "h1" | "h2"; mode?: ReaderMode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const loading = state === "loading";
  const editionDate = date && validEditionDate(date) ? date : null;
  const [year, month, day] = editionDate?.split("-") ?? [];
  const archiveFirst = state === "empty" || state === "invalid";
  const noun = mode === "delivery" ? "뉴스레터" : "뉴스";
  const title = loading ? noun + "를 불러오고 있어요"
    : state === "empty" ? "이번 뉴스레터에 기사가 없어요"
    : state === "invalid" ? "발행일 링크를 확인해 주세요"
    : mode === "delivery" ? "뉴스레터를 열지 못했어요" : "뉴스를 불러오지 못했어요";
  const description = loading ? ""
    : state === "empty" ? "지난 뉴스에서 다른 날의 기사를 읽어보세요."
    : state === "invalid" ? "링크에 담긴 날짜가 올바르지 않아요. 지난 뉴스에서 발행일을 선택해 주세요."
    : "기사가 있는지 확인하지 못했어요. 다시 불러오거나 지난 뉴스를 살펴보세요.";
  // Explicit native tab order keeps this recovery link reachable on mobile WebKit, too.
  const archive = <Link href="/archive" tabIndex={0} className={archiveFirst ? styles.statusPrimary : styles.statusSecondary} prefetch={false}>
    지난 뉴스 보기 <ArrowRight size={16} aria-hidden="true" />
  </Link>;
  const retry = <button className={archiveFirst ? styles.statusSecondary : styles.statusPrimary} type="button" onClick={() => {
    titleRef.current?.focus({ preventScroll: true });
    onRetry();
  }}><RefreshCw size={16} aria-hidden="true" /> 다시 불러오기</button>;
  return <section className={styles.state} aria-busy={loading}>
    {!loading && editionDate && <time dateTime={editionDate} className={styles.statusDate}>{year}년 {Number(month)}월 {Number(day)}일</time>}
    <div role="status"><Heading className={styles.statusTitle} ref={titleRef} tabIndex={-1}>{title}</Heading>
      {description && <p>{description}</p>}
    </div>
    {loading && <div className={styles.loadingLines} aria-hidden="true"><span /><span /><span /></div>}
    {!loading && <div className={styles.stateActions}>
      {archiveFirst ? archive : retry}
      {state === "empty" ? retry : !archiveFirst ? archive : null}
      {date && mode === "briefing" && <a className={styles.statusSecondary} href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/briefing/"}>최근 뉴스로</a>}
    </div>}
  </section>;
}

function ReceivedEdition({ briefing, fragment, report, showLatest, mode, publicEdition }: {
  briefing: Briefing; fragment: string; report: boolean; showLatest: boolean; mode: ReaderMode; publicEdition: boolean;
}) {
  const { id, stories, briefingDate } = briefing;
  const [settings] = useState(() => readingSettings(readReceivedStorage("achim-gyeol-reader-preferences")));
  const [view, setView] = useState<EditionView>(defaultEditionView);
  const { category, query, order } = view;
  const core = useMemo(() => coreStories(briefing), [briefing]);
  const ordered = useMemo(() => readingOrder(stories, core, settings.categories), [stories, core, settings.categories]);
  const matches = useMemo(() => filterEditionStories(ordered.stories, { category, query, order }),
    [ordered.stories, category, query, order]);
  const requested = fragmentStoryId(fragment);
  const story = requested === null ? undefined : stories.find(item => item.id === requested);
  const selectedId = story?.id ?? null;
  useStoryMetadata(briefing, story, mode);
  const opener = useRef<{ id: string; top: number; storyId: number } | null>(null);
  const lastArticle = useRef<number | null>(null);
  const readKey = "achim-gyeol-read-" + id;
  const [read, setRead] = useState(() => loadReadIds(readKey, stories));
  const listId = contentsId(mode);
  const delivery = mode === "delivery";
  const readRef = useRef(read);
  const [font, setFont] = useState<FontSize>(() => {
    const saved = readReceivedStorage(fontKey);
    return saved === "small" || saved === "large" ? saved : "normal";
  });
  useEffect(() => {
    if (report) void reportReaderEvent("BRIEFING_OPEN", id);
  }, [report, id]);

  useEffect(() => {
    // WebKit can coalesce several hash changes into a single paint. Remember
    // each opened article before a later navigation can cancel the focus work.
    const previous = lastArticle.current;
    lastArticle.current = selectedId;
    if (selectedId !== null && !readRef.current.has(selectedId)) {
      const next = new Set(readRef.current).add(selectedId);
      readRef.current = next;
      writeReceivedStorage(readKey, JSON.stringify([...next]));
      if (report) {
        void reportReaderEvent("CARD_VIEW", id, selectedId);
        if (next.size === stories.length) void reportReaderEvent("COMPLETE", id);
      }
    }
    const focusAtNavigation = document.activeElement;
    let stopRestoring: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      setRead(readRef.current);
      if (selectedId !== null && selectedId !== previous) {
        const article = document.getElementById(`news-${selectedId}`);
        // A native hash jump may already have focused the article. Don't steal
        // focus back if the reader has moved on to a toolbar or section link.
        if (document.activeElement === focusAtNavigation || document.activeElement === article || document.activeElement === document.body) {
          window.scrollTo({ top: 0, behavior: "instant" });
          article?.focus({ preventScroll: true });
        }
      } else if (selectedId === null && (previous !== null || fragment === `#${listId}`)) {
        const origin = opener.current;
        const row = (origin && document.getElementById(origin.id)) ??
          (previous !== null ? document.getElementById(rowId(mode, origin?.storyId ?? previous)) : null);
        const target = row ?? document.getElementById(listId);
        target?.focus({ preventScroll: true });
        if (row && origin?.id === row.id) {
          stopRestoring = restoreRow(row, origin.top, listId);
        } else {
          target?.scrollIntoView({ block: row ? "center" : "start", behavior: "instant" });
        }
        opener.current = null;
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      stopRestoring?.();
    };
  }, [selectedId, fragment, readKey, report, id, stories.length, listId, mode]);

  // Keep the dated URL on the link for copying/new tabs. Within the same
  // edition, a fragment transition retains the order, form and opener.
  function openArticle(event: MouseEvent<HTMLAnchorElement>, articleId: number) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (!story) opener.current = {
      id: event.currentTarget.id,
      top: event.currentTarget.getBoundingClientRect().top,
      storyId: articleId,
    };
    window.location.hash = "news-" + articleId;
  }

  if (!story) return <NewsEditionIndex mode={mode} briefing={briefing}
    view={view} matches={matches} read={read} showLatest={showLatest}
    coreIds={new Set(core.map(item => item.id))} personalized={ordered.personalized}
    missingStory={fragment.startsWith("#news-")} onViewChange={setView} onOpen={openArticle} />;

  // A pasted article can lie outside the selected section.
  const within = matches.some(item => item.id === story.id);
  const scope = within ? category : "";
  const sequence = within ? matches : ordered.stories;
  const offset = sequence.findIndex(item => item.id === story.id);
  const previous = sequence[offset - 1];
  const next = sequence[offset + 1];
  const href = (item: Story) => linkTo(mode, item.id, briefingDate);
  return <div className={styles.reading} data-font={font}>
    <ArticleNavigation key={"tools-" + story.id} storyId={story.id} className={styles.readingBar} back={
      <a href={"#" + listId} className={styles.textAction} aria-label={delivery ? "뉴스 목록" : "기사 목록"}>
        <ArrowLeft size={18} aria-hidden="true" /><span><span className={styles.listPrefix}>{delivery ? "뉴스 " : "기사 "}</span>목록</span>
      </a>
    }>
      <div className={styles.fontControls} role="group" aria-label="글자 크기">
        <span aria-hidden="true">글자 크기</span>
        {fontOptions.map(([size, label]) => <button type="button" key={size} aria-pressed={size === font}
          onClick={() => { setFont(size); writeReceivedStorage(fontKey, size); }}>{label}</button>)}
      </div>
      {next && <a href={href(next)} className={styles.nextQuick}
        onClick={event => openArticle(event, next.id)}>
        <span><span>다음</span><span className={styles.nextLabel}>{scope ? " " + scope + " 기사" : " 뉴스"}</span></span>
        <ArrowRight size={18} aria-hidden="true" />
      </a>}
    </ArticleNavigation>
    <ReceivedStory key={story.id} story={story} briefing={briefing} depth={settings.digestSize} mode={mode}
      position={offset + 1} total={sequence.length} scope={scope} publicEdition={publicEdition} report={report} />
    <nav className={styles.neighbors} aria-label="이전·다음 기사">
      {next && <a className={styles.nextHeadline} href={href(next)} onClick={event => openArticle(event, next.id)}>
        <span>{scope ? "다음 " + scope + " 기사" : "다음 기사"} <ArrowRight size={16} aria-hidden="true" /></span><strong>{next.title}</strong>
      </a>}
      {previous && <a className={styles.previousHeadline} href={href(previous)} onClick={event => openArticle(event, previous.id)}>
        <span><ArrowLeft size={15} aria-hidden="true" /> {scope ? "이전 " + scope + " 기사" : "이전 기사"}</span><strong>{previous.title}</strong>
      </a>}
      <a className={styles.neighborIndex} href={"#" + listId}>
        <span>{scope ? scope + " 목록으로" : delivery ? "뉴스 목록으로" : "기사 목록으로"} <ArrowRight size={15} aria-hidden="true" /></span>
      </a>
    </nav>
  </div>;
}

function ReceivedStory({ story, briefing, depth, mode, position, total, scope, publicEdition, report }: {
  story: Story; briefing: Briefing; depth: "compact" | "standard" | "deep"; mode: ReaderMode;
  position: number; total: number; scope: string; publicEdition: boolean; report: boolean;
}) {
  const date = briefing.briefingDate;
  const coverage = briefing.coverageDate || (date && coverageDate(date));
  const [message, setMessage] = useState("");
  async function share() {
    const url = new URL(linkTo(mode, story.id, date), location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: story.title, url });
      else { await navigator.clipboard.writeText(url); setMessage("이 뉴스의 링크를 복사했어요."); }
      if (report) void reportReaderEvent("SHARE", briefing.id, story.id);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("링크를 공유하지 못했어요. 브라우저 주소를 복사해 주세요.");
    }
  }
  const cited = useMemo(() => citedLinks(story), [story]);
  const confidence = confirmationLabel(story);
  const sources = story.sources.flatMap(source => {
    const href = safeNewsUrl(source.url);
    return href ? [{ href, publisher: source.publisher, publishedAt: source.publishedAt, primary: source.primarySource === true }] : [];
  });
  const sourcesHeading = useRef<HTMLHeadingElement>(null);
  // The rendered section, not the raw API field, determines whether a jump is available.
  const [checkSection, setCheckSection] = useState<HTMLElement | null>(null);
  return <article id={`news-${story.id}`} data-story-id={story.id} tabIndex={-1} aria-labelledby={`received-headline-${story.id}`} className={styles.story}>
    <div className={styles.articleMeta}>
      <span><strong>{story.category}</strong><time dateTime={date}>{date ? formatIssueDate(date) : briefing.dateLabel} 발행</time>{confidence && <span className={styles.confidence}>{confidence}</span>}</span>
      <span className={styles.folioCount} aria-label={`${scope || "전체"} ${total}건 중 ${position}번째`}>{scope || "전체"} <b>{position}</b> / {total}</span>
    </div>
    <h1 id={`received-headline-${story.id}`}>{story.title}</h1>
    <div className={styles.articleByline}>
      {checkSection && <button type="button" className={styles.checkJump} aria-label="확인할 점 보기"
        onClick={() => visitArticleSection(checkSection)}>
        확인할 점 <ArrowDown size={15} aria-hidden="true" />
      </button>}
      {sources.length > 0 && <button className={styles.sourceJump} type="button" onClick={() => {
        if (sourcesHeading.current) visitArticleSection(sourcesHeading.current);
      }}>원문 {sources.length}건 보기 <ArrowDown size={16} aria-hidden="true" /></button>}
      {sources.length > 0 && <span>{sources[0].publisher}{sources.length > 1 && " 외 " + (sources.length - 1) + "개 원문"}</span>}
    </div>
    {coverage && <p className={actions.coverage}>{formatIssueDate(coverage)} 보도 기준 · {depth === "compact" ? "빠르게" : depth === "deep" ? "깊게" : "기본"} 읽기</p>}
    <ArticleBody story={story} date={date} depth={depth} evidenceLabel={mode === "delivery" ? "근거 확인" : "근거와 출처 더 보기"} checkRef={setCheckSection} />
    <footer className={styles.articleFooter}>
      {!!sources.length && <section aria-labelledby="received-sources">
        <h2 id="received-sources" data-reading-section="원문과 출처" tabIndex={-1} ref={sourcesHeading}>원문과 출처</h2>
        <ul>{sources.map(({ href, publisher, publishedAt, primary }, index) => <li key={index}>
          <a className={styles.sourceLink} href={href} target="_blank" rel="noopener noreferrer">
            <span>{mode === "briefing" && <span className={styles.visuallyHidden}>원문 읽기 </span>}{publisher || "원문 기사"}<SourceRole cited={cited} url={href} />{primary && <small className={styles.sourceType}>1차 자료</small>}</span>
            <span className={styles.sourceMeta}><SourcePublication value={publishedAt} /><ArrowUpRight size={16} aria-hidden="true" /></span>
          </a>
          <SourceSentences cited={cited} url={href} publisher={publisher} />
        </li>)}</ul>
      </section>}
      {!sources.length && <p className={actions.coverage}>연결된 원문이 없어요.</p>}
      <div className={actions.storyActions}>
        {date && <button type="button" onClick={share}><Share2 size={16} aria-hidden="true" /> 공유</button>}
        {publicEdition && <ReportIssue stories={briefing.stories} storyId={story.id} />}
      </div>
      {message && <p role="status">{message}</p>}
      {report && <StoryInterest story={story} />}
    </footer>
  </article>;
}

function StoryInterest({ story }: { story: Story }) {
  const [selection, setSelection] = useState<StoryInterest | null>(story.viewerInterest ?? null);
  const [status, setStatus] = useState('idle');
  async function save(interest: StoryInterest) {
    const previous = selection; setSelection(interest); setStatus('saving');
    try { const response = await fetch(`${receivedApiBase}/api/stories/${story.id}/interest`, { method: 'PUT', headers: receivedDeviceHeaders(), body: JSON.stringify({ interest }) }); if (!response.ok) throw new Error(); setStatus('saved'); }
    catch { setSelection(previous); setStatus('error'); }
  }
  return <section className={actions.interest} aria-label="이 뉴스 관심도"><h3>이 주제가 흥미로웠나요?</h3><div><button type="button" aria-pressed={selection === 'INTERESTED'} disabled={status === 'saving'} onClick={() => void save('INTERESTED')}><ThumbsUp size={14} /> 흥미로웠어요</button><button type="button" aria-pressed={selection === 'NOT_INTERESTED'} disabled={status === 'saving'} onClick={() => void save('NOT_INTERESTED')}><ThumbsDown size={14} /> 관심 없어요</button></div><p role="status">{status === 'saved' ? '다음 브리핑의 순서에 반영했어요.' : status === 'error' ? '저장하지 못했어요. 다시 눌러 주세요.' : status === 'saving' ? '저장하고 있어요.' : '핵심 뉴스는 숨기지 않고 관심 분야를 조금 앞에 보여드려요.'}</p></section>;
}

function loadReadIds(key: string, stories: readonly Story[]) {
  try {
    const saved: unknown = JSON.parse(readReceivedStorage(key) ?? "[]");
    if (!Array.isArray(saved)) return new Set<number>();
    const ids = new Set(stories.map(story => story.id));
    return new Set(saved.filter((id): id is number => typeof id === "number" && ids.has(id)));
  } catch { return new Set<number>(); }
}

async function reportReaderEvent(type: string, editionId: number, storyId?: number) {
  try {
    await fetch(`${receivedApiBase}/api/reader/events`, {
      method: "POST", headers: receivedDeviceHeaders(), keepalive: true, body: JSON.stringify({ type, editionId, storyId }),
    });
  } catch { /* A reader event must not interrupt the edition. */ }
}
