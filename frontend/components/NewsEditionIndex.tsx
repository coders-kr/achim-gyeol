"use client";

import { useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowDown, ArrowRight, Check, ChevronDown, Search, X } from "lucide-react";
import { briefingCategoryOrder, type Briefing, type Story } from "@/lib/briefing";
import { confirmationLabel, defaultEditionView, editionPageSize, editionSourceCount, safeNewsUrl, type EditionView } from "@/lib/daily-letter";
import { coverageDate, formatIssueDate, storyHref, type ReaderMode } from "@/lib/edition";
import { composeFullArticle } from "@/lib/received-reading";
import { articleImage, storyAngle } from "./StoryNotes";
import styles from "./ReceivedBriefing.module.css";
import tools from "./DailyBriefingLetter.module.css";

type OnOpen = (event: MouseEvent<HTMLAnchorElement>, id: number) => void;
type IndexProps = {
  briefing: Briefing;
  mode: ReaderMode;
  view: EditionView;
  matches: Story[];
  coreIds: Set<number>;
  personalized: boolean;
  read: ReadonlySet<number>;
  showLatest: boolean;
  missingStory: boolean;
  onViewChange: (view: EditionView) => void;
  onOpen: OnOpen;
};

export const contentsId = (mode: ReaderMode) => mode === "briefing" ? "mail-contents" : "received-contents";
export const rowId = (mode: ReaderMode, id: number) => (mode === "briefing" ? "list-story-" : "received-story-") + id;

export function NewsEditionIndex({ briefing, mode, view, matches, coreIds, personalized, read, showLatest, missingStory, onViewChange, onOpen }: IndexProps) {
  const delivery = mode === "delivery";
  const search = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLSelectElement>(null);
  const { stories, briefingDate } = briefing;
  const counts = useMemo(() => {
    const categories = new Map<string, number>();
    for (const story of stories) {
      const category = story.category.trim() || "기타";
      categories.set(category, (categories.get(category) ?? 0) + 1);
    }
    return categories;
  }, [stories]);
  const categories = [...new Set<string>([...briefingCategoryOrder, ...counts.keys()])].filter(name => counts.has(name));
  const target = delivery ? "received-story-list" : "edition-results";
  const visible = delivery ? matches : matches.slice(0, view.visible);
  const remaining = matches.length - visible.length;
  const unfiltered = !view.query.trim() && !view.category;
  const editingOrder = unfiltered && view.order === "edition";
  const opened = matches.filter(story => read.has(story.id)).length;
  const nextUnread = matches.find(story => !read.has(story.id));
  const date = briefingDate ? formatIssueDate(briefingDate) : briefing.dateLabel;
  const coverage = briefing.coverageDate || (briefingDate && coverageDate(briefingDate));
  const update = (change: Partial<EditionView>) => onViewChange({ ...view, visible: editionPageSize, ...change });
  function showMore() {
    const firstNew = matches[view.visible];
    update({ visible: view.visible + editionPageSize });
    if (firstNew) requestAnimationFrame(() => document.getElementById(rowId(mode, firstNew.id))?.focus());
  }
  return <section id={contentsId(mode)} tabIndex={-1} className={styles.contents}
    aria-label={view.category ? view.category + " 기사" : "전체 기사"}>
    <header className={styles.intro}>
      <div className={styles.editionEyebrow}>
        {showLatest && <span>최근 발행</span>}
        <time dateTime={briefingDate}>{date}{!showLatest && briefing.productionReady && " 발행"}</time>
      </div>
      <h1 id="received-edition-title" tabIndex={-1}>아침 뉴스</h1>
      <span className={styles.editionFacts}>기사 {stories.length}건</span>
      {coverage && <div className={tools.coverage}>{formatIssueDate(coverage)} 보도 기준</div>}
    </header>
    <div className={tools.filters}>
      <div className={tools.search}>
        <Search size={17} aria-hidden="true" />
        <input ref={search} type="search" aria-label="기사 검색" aria-controls={target} value={view.query}
          placeholder="이 발행본에서 검색" onChange={event => update({ query: event.target.value })} />
        {view.query && <button type="button" aria-label="검색어 지우기" onClick={() => {
          update({ query: "" });
          search.current?.focus();
        }}><X size={17} aria-hidden="true" /></button>}
      </div>
      {delivery && counts.size > 1 && <div className={styles.sectionControls}>
        <label className={styles.sectionPicker}>
          <span className={styles.visuallyHidden}>뉴스 분야</span>
          <select ref={picker} id="received-category" value={view.category} aria-controls={target}
            onChange={event => update({ category: event.target.value })}>
            <option value="">전체 {stories.length}건</option>
            {Array.from(counts, ([name, count]) => <option key={name} value={name}>{name} {count}건</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>
        {view.category && <button type="button" className={styles.allSections} onClick={() => {
          update({ category: "" });
          picker.current?.focus();
        }}>전체 보기</button>}
      </div>}
      <label className={styles.sectionPicker}>
        <span className={styles.visuallyHidden}>기사 정렬</span>
        <select aria-controls={target} value={view.order}
          onChange={event => update({ order: event.target.value === "sources" ? "sources" : "edition" })}>
          <option value="edition">{personalized ? "핵심·관심 순" : "편집 순서"}</option>
          <option value="sources">출처 많은 순</option>
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </label>
      {!delivery && counts.size > 1 && <div className={tools.categories} role="group" aria-label="기사 분야">
        <button type="button" aria-pressed={!view.category} aria-controls={target} onClick={() => update({ category: "" })}>전체</button>
        {categories.map(category => <button key={category} type="button" aria-pressed={view.category === category}
          aria-controls={target} onClick={() => update({ category })}>{category} <span aria-hidden="true">{counts.get(category)}</span></button>)}
      </div>}
    </div>
    {missingStory && <p className={styles.notice} role="status">이 링크의 기사는 현재 편에서 찾을 수 없어요. 아래 목록에서 다시 찾아보세요.</p>}
    <div className={tools.result}>
      {view.category && !delivery && <h2>{view.category} 기사</h2>}
      <span aria-live="polite" role={delivery ? undefined : "status"}>
        {view.query.trim() || (!delivery && view.category)
          ? "찾은 기사 " + matches.length + "건" : remaining > 0 ? matches.length + "건 중 " + visible.length + "건 표시" : ""}
      </span>
      {view.order === "sources" && matches.length > 1 && <span>서로 다른 출처가 많은 순서예요.</span>}
    </div>
    {opened > 0 && <aside className={styles.readProgress} aria-label="이 기기의 읽기 기록">
      <strong><Check size={15} aria-hidden="true" />{opened} / {matches.length}편 열어봄</strong>
      <progress value={opened} max={matches.length} aria-hidden="true" />
      {nextUnread && <a id="received-continue" href={linkTo(mode, nextUnread.id, briefingDate)}
        onClick={event => onOpen(event, nextUnread.id)} className={styles.textAction}>이어서 읽기 <ArrowRight size={16} aria-hidden="true" /></a>}
    </aside>}
    {visible.length ? <ol id={target} className={styles.storyList}>
      {visible.map((story, index) => <StoryRow key={story.id} mode={mode} story={story} date={briefingDate} index={index}
        lead={editingOrder && index === 0} core={coreIds.has(story.id)} opened={read.has(story.id)} onOpen={onOpen} />)}
    </ol> : <div id={target} className={tools.empty}>
      <h2>조건에 맞는 기사가 없어요</h2>
      <p>검색어를 바꾸거나 다른 분야를 골라보세요.</p>
      <button className={styles.statusSecondary} type="button" onClick={() => { onViewChange(defaultEditionView); search.current?.focus(); }}>전체 기사 보기</button>
    </div>}
    {remaining > 0 && <button type="button" onClick={showMore} className={tools.more}>
      기사 더 보기 +{Math.min(remaining, editionPageSize)}건 <ArrowDown size={16} aria-hidden="true" />
    </button>}
  </section>;
}

export function linkTo(mode: ReaderMode, id: number, date?: string) {
  return date ? (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + storyHref(date, id, mode) : "#news-" + id;
}

function leadFollowUp(story: Story) {
  if (story.verificationStatus !== "VERIFIED" || story.corrections?.length || !story.whatToWatch) return;
  const { watch } = composeFullArticle(story);
  if (watch.length === 1 && watch[0].length <= 80 && watch[0] !== story.oneLineSummary && watch[0] !== story.title) return watch[0];
}

function StoryRow({ story, index, date, opened, onOpen, mode, lead, core }: {
  story: Story; index: number; date?: string; opened: boolean; onOpen: OnOpen; mode: ReaderMode; lead: boolean; core: boolean;
}) {
  const delivery = mode === "delivery";
  const confidence = confirmationLabel(story);
  const detail = storyAngle(story, date) || (lead ? leadFollowUp(story) : undefined);
  const angle = detail !== story.title ? detail : undefined;
  const sources = story.sources.filter(source => safeNewsUrl(source.url));
  const count = editionSourceCount(story);
  const href = articleImage(story);
  const [failed, setFailed] = useState<string>();
  const hasPhoto = !!href && href !== failed;
  return <li className={lead ? styles.leadItem : undefined}>
    <a href={linkTo(mode, story.id, date)} id={rowId(mode, story.id)} className={styles.row}
      onClick={event => onOpen(event, story.id)}
      data-received-story={delivery ? story.id : undefined} data-list-story={delivery ? undefined : story.id}
      data-lead={lead} data-core={core} data-has-photo={hasPhoto}>
      <span className={styles.rowText}>
        <span className={styles.rowHeading}>
          <span className={styles.rowMeta}>
            <span className={styles.folio} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            {core && <span className={tools.core}>핵심</span>}
            <span className={styles.sectionName}>{story.category.trim() || "기타"}</span>
            {!!story.corrections?.length && <span className={styles.confidence}>정정</span>}
            {confidence && <span className={styles.confidence}>{confidence}</span>}
            {opened && <span className={styles.readMark}><Check size={12} aria-hidden="true" />{delivery ? "열어봄" : "읽음"}</span>}
          </span>
          <strong>{story.title}</strong>
          {!lead && hasPhoto && <span className={styles.thumbnail}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={href} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(href)} />
          </span>}
        </span>
        {angle && <span className={styles.angle}>{angle}</span>}
        <span className={styles.rowFooter}>
          {sources.length > 0 && <span className={styles.rowSources}>
            {sources[0].publisher}{count > 1 && " · 출처 " + count + "곳"}
          </span>}
          <span className={styles.rowAction}>기사 읽기 <ArrowRight size={17} aria-hidden="true" /></span>
        </span>
      </span>
      {lead && hasPhoto && <figure className={styles.photo + " " + styles.rowPhoto} data-news-photo>
        <span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={href} alt={story.title + " 관련 사진"} loading="eager" fetchPriority="high" decoding="async"
            referrerPolicy="no-referrer" onError={() => setFailed(href)} />
        </span>
        {story.imagePublisher && <figcaption>사진 · {story.imagePublisher}</figcaption>}
      </figure>}
    </a>
  </li>;
}
