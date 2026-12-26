"use client";

import Link from "next/link";
import { Bookmark, Search } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { fetchArchive, returnKey, searchArchive, takeArchivePosition, type ArchiveFilters, type ArchivePosition, type EditionPreview, type SearchHit } from "@/lib/archive";
import { validEditionDate } from "@/lib/daily-letter";
import { storyHref } from "@/lib/edition";
import { defaultReaderPreferences } from "@/lib/experience";
import { restoreRow } from "@/lib/restore-row";
import styles from "./ReaderArchive.module.css";

const savedKey = "achim-gyeol-saved-editions";
const initial: ArchiveFilters = { query: "", date: "", category: "", savedOnly: false };
const dayFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "short" });
const dayLabel = (date: string) => dayFormat.format(new Date(date));

export function ReaderArchive() {
  const [filters, setFilters] = useState(initial);
  const [saved, setSaved] = useState<string[]>([]);
  const [storageNotice, setStorageNotice] = useState("");
  const [position, setPosition] = useState<ArchivePosition | null>();
  const savedRef = useRef<string[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const restore = takeArchivePosition();
      if (restore) setFilters(restore.filters);
      setPosition(restore ?? null);
      try {
        const parsed: unknown = JSON.parse(localStorage.getItem(savedKey) ?? "[]");
        savedRef.current = Array.isArray(parsed)
          ? Array.from(new Set<string>(parsed.filter(value => typeof value === "string" && validEditionDate(value)))).sort().reverse()
          : [];
        setSaved(savedRef.current);
      } catch { setStorageNotice("이 기기의 저장한 브리핑을 확인하지 못했어요. 지난 뉴스는 계속 읽을 수 있습니다."); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function toggleSaved(date: string) {
    const current = savedRef.current;
    const removing = current.includes(date);
    const next = removing ? current.filter(day => day !== date) : [...current, date].sort().reverse();
    if (removing && filters.savedOnly && filters.date === date) change({ date: "" });
    savedRef.current = next;
    setSaved(next);
    try {
      localStorage.setItem(savedKey, JSON.stringify(next));
      setStorageNotice("");
    } catch { setStorageNotice("기기 저장소를 사용할 수 없어 이번 화면에만 반영했어요. 저장소를 허용한 뒤 다시 저장해 주세요."); }
  }

  function change(update: Partial<ArchiveFilters>) {
    setPosition(null);
    setFilters(current => ({ ...current, ...update }));
  }

  const searching = Boolean(filters.query.trim() || filters.date || filters.category);
  const filtered = searching || filters.savedOnly;
  const reset = () => change(initial);
  return <div className={styles.archive}>
    <header className={styles.heading}>
      <h1>지난 뉴스</h1>
      {filtered && <button type="button" onClick={reset}>필터 초기화</button>}
    </header>
    <div className={styles.tools} role="search" aria-label="지난 뉴스">
      <label className={styles.search}>
        <Search size={19} aria-hidden="true" />
        <input aria-label="전체 기사 제목 검색" type="search" maxLength={300} value={filters.query}
          onChange={event => change({ query: event.target.value })} placeholder="전체 기사 제목 검색" />
      </label>
      {filters.savedOnly && saved.length > 0 ? <select className={styles.date}
        aria-label="발행일" value={filters.date} onChange={event => change({ date: event.target.value })}>
        <option value="">저장한 날짜</option>
        {filters.date && !saved.includes(filters.date) && <option value={filters.date}>{filters.date}</option>}
        {saved.map(date => <option key={date} value={date}>{date}</option>)}
      </select> : <label className={styles.date}>
        <span>발행일</span>
        <input aria-label="발행일" type="date" value={filters.date} onChange={event => change({ date: event.target.value })} />
      </label>}
      <select aria-label="분야" value={filters.category} onChange={event => change({ category: event.target.value })}>
        <option value="">전체 분야</option>
        {defaultReaderPreferences.categories.map(item => <option key={item}>{item}</option>)}
      </select>
      <button className={styles.saved} type="button" aria-pressed={filters.savedOnly}
        onClick={() => change({ savedOnly: !filters.savedOnly })}>
        저장함
      </button>
    </div>
    {storageNotice && <p className="archive-storage-notice" role="status">{storageNotice}</p>}
    {position !== undefined && <ArchiveResults key={JSON.stringify([filters.query.trim(), filters.category, filters.date])}
      filters={filters} searching={searching} saved={saved} toggleSaved={toggleSaved} position={position} reset={reset} />}
  </div>;
}

type ResultsProps = {
  filters: ArchiveFilters;
  searching: boolean;
  saved: string[];
  position: ArchivePosition | null;
  toggleSaved: (date: string) => void;
  reset: () => void;
};

type ArchiveRow = EditionPreview | SearchHit;
const dateOf = (row: ArchiveRow) => "briefingDate" in row ? row.briefingDate : row.id;

function ArchiveResults({ filters, searching, saved, position, toggleSaved, reset }: ResultsProps) {
  const [rows, setRows] = useState<ArchiveRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [request, setRequest] = useState<{ cursor?: string }>({});
  const [next, setNext] = useState<string>();
  const [expanded, setExpanded] = useState<string[]>(position?.expanded ?? []);
  const pageCount = useRef(0);
  const restore = useRef(position);
  const focusNext = useRef<string | null>(null);
  const { date, category, savedOnly } = filters;
  const query = filters.query.trim();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timeout = 0;
    let unmounted = false;
    const timer = window.setTimeout(async () => {
      timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const result = searching
          ? await searchArchive(signal, { query, date, category, savedOnly: false }, request.cursor)
          : await fetchArchive(signal, request.cursor);
        if (signal.aborted) return;
        const items = "items" in result ? result.items : result.editions;
        pageCount.current++;
        if (request.cursor && !restore.current) focusNext.current = items.length ? String(items[0].id) : null;
        setRows(current => {
          const seen = new Set(current.map(row => row.id));
          return [...current, ...items.filter(row => !seen.has(row.id))];
        });
        setNext(result.next ?? undefined);
        if (result.next && restore.current && pageCount.current < restore.current.pages) {
          setRequest({ cursor: result.next });
        } else setStatus("ready");
      } catch {
        if (!unmounted) setStatus("error");
      } finally { clearTimeout(timeout); }
    }, query && !request.cursor && !restore.current ? 260 : 0);
    return () => { unmounted = true; clearTimeout(timer); clearTimeout(timeout); controller.abort(); };
  }, [request, query, date, category, searching]);

  useEffect(() => {
    if (status !== "ready") return;
    const old = restore.current;
    const id = focusNext.current;
    restore.current = null;
    focusNext.current = null;
    if (old) {
      const link = document.getElementById(old.target);
      if (link) {
        link.focus({ preventScroll: true });
        return restoreRow(link, old.top, "archive-results");
      }
    } else if (id) document.getElementById("archive-row-" + id)?.focus();
  }, [status]);

  function remember(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const item = event.currentTarget;
    const state: ArchivePosition = {
      target: item.id, top: item.getBoundingClientRect().top, pages: pageCount.current, filters, expanded,
    };
    try { sessionStorage.setItem(returnKey, JSON.stringify(state)); } catch { /* Navigation still works. */ }
  }

  function load(cursor?: string) {
    setStatus("loading");
    setRequest({ cursor });
  }
  function saveButton(day: string) {
    const selected = saved.includes(day);
    const label = Number(day.slice(5, 7)) + "월 " + Number(day.slice(8)) + "일";
    return <button className={styles.bookmark} type="button" aria-label={label + (selected ? " 저장 해제" : " 저장")}
      aria-pressed={selected} onClick={() => toggleSaved(day)}>
      <Bookmark size={20} fill={selected ? "currentColor" : "none"} aria-hidden="true" />
    </button>;
  }

  const visible = savedOnly ? rows.filter(row => saved.includes(dateOf(row))) : rows;
  const filtered = searching || savedOnly;
  const hasMore = Boolean(next && (!savedOnly || saved.length));
  return <section id="archive-results" aria-label={searching ? "검색된 기사" : "날짜별 브리핑"} aria-busy={status === "loading"}>
    {filtered && status === "ready" && !!visible.length && <p className={styles.resultCount} aria-live="polite">
      {savedOnly && "저장한 브리핑 · "}{searching ? "기사 " : "발행일 "}{visible.length}{searching ? "건" : "개"}{hasMore && " 표시 중"}
    </p>}
    <div className={styles.list}>
      {visible.map(row => {
        const day = dateOf(row);
        const open = expanded.includes(day);
        if ("briefingDate" in row) return <article key={row.id} id={"archive-row-" + row.id} tabIndex={-1} className={styles.row}>
          <div className={styles.meta}><time dateTime={day}>{dayLabel(day)}</time><span>{row.category}</span>{saveButton(day)}</div>
          <h2><Link id={"archive-story-" + row.id} onClick={remember} prefetch={false} href={storyHref(day, row.id)}>{row.title}</Link></h2>
        </article>;

        const editionLink = "/briefing/?date=" + day;
        const title = (index: number) => {
          const id = row.headlineIds?.[index];
          return id ? <Link id={"archive-story-" + id} onClick={remember} prefetch={false} href={storyHref(day, id)}>{row.headlines[index]}</Link>
            : row.headlines[index];
        };
        return <article key={day} id={"archive-row-" + day} tabIndex={-1} className={styles.row} data-edition={day}>
          <div className={styles.meta}><time dateTime={day}>{dayLabel(day)}</time>{saveButton(day)}</div>
          <h2>{title(0) || row.lead}</h2>
          {row.headlines.length > 1 && <div id={"archive-preview-" + day} hidden={!open} className={styles.preview}>
            {row.headlines.slice(1).map((_, i) => <div key={i}>{title(i + 1)}</div>)}
          </div>}
          <div className={styles.actions}>
            <Link id={"archive-read-" + day} href={editionLink} prefetch={false} onClick={remember}>전체 {row.storyCount}건 읽기</Link>
            {row.headlines.length > 1 && <button type="button" aria-expanded={open}
              aria-controls={"archive-preview-" + day} onClick={() => setExpanded(current =>
                open ? current.filter(value => value !== day) : [...current, day])}>
              {open ? "미리보기 접기" : "제목 " + (row.headlines.length - 1) + "건 더 보기"}
            </button>}
          </div>
        </article>;
      })}
    </div>
    {status === "loading" && <p className={styles.message} role="status">{searching ? "기사 제목을 찾고 있어요." : "지난 뉴스를 불러오고 있어요."}</p>}
    {status === "error" && <div className={styles.message} role="alert">
      {request.cursor ? "이전 발행분을 불러오지 못했어요." : "지난 뉴스를 불러오지 못했어요."} 연결을 확인해 주세요.
      <button type="button" onClick={() => load(request.cursor)}>{request.cursor ? "이전 발행분 다시 시도" : "다시 시도"}</button>
    </div>}
    {status === "ready" && !visible.length && <p className={styles.message} role="status">
      {hasMore && savedOnly && !date ? "불러온 기사 중에는 일치하는 저장본이 없어요. 저장한 날짜를 선택하거나 이전 발행분을 확인해 주세요."
        : hasMore ? "불러온 날짜에 해당하는 결과가 없어요. 이전 발행분에서도 찾아보세요."
        : !filtered ? "아직 발행된 브리핑이 없습니다."
        : searching ? "조건에 맞는 기사가 없습니다."
        : "조건에 맞는 브리핑이 없습니다."}
      {filtered && <button type="button" onClick={reset}>전체 보기</button>}
    </p>}
    {status === "ready" && hasMore && <button type="button" className={styles.more} onClick={() => load(next)}>
      {searching ? "검색 결과 더 보기" : "이전 발행분 더 보기"}
    </button>}
  </section>;
}
