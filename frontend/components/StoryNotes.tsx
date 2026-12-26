import { useState } from "react";
import { ArrowUpRight, BookOpen, ChevronDown, MessageCircleQuestion } from "lucide-react";
import { earlierEditions, readerQuestion } from "@/lib/reading-context";
import type { Story } from "@/lib/briefing";
import { newsPhotoUrl, safeNewsUrl } from "@/lib/daily-letter";
import { composeFullArticle, articleEvidence, corroboratedStatements, relatedGlossaryTerm, showAdditionalFigures } from "@/lib/received-reading";
import { editionNote } from "@/lib/newsletter/edition-notes";
import { explainHeadline, transitExample } from "@/lib/reading-guide";
import styles from "./StoryNotes.module.css";

export function storyAngle(story: Story, date?: string) {
  if (story.corrections?.length) return composeFullArticle(story).body[0];
  if (story.verificationStatus === "CONFLICTING") return composeFullArticle(story).cautions[0];
  return editionNote(story, date)?.heading;
}

export function EditionContext({ note }: { note: ReturnType<typeof editionNote> }) {
  if (!note) return null;
  return <section className={styles.followup} aria-label="추가 보도" data-reading-section={note.heading}>
    <span className={styles.kicker}>{note.compareFigures ? "수치 비교" : "추가 보도"} · <time dateTime={note.asOf}>{note.asOf.replace(/^(\d+)-(\d+)-(\d+)$/, "$1년 $2월 $3일")} 기준</time></span>
    <h2>{note.heading}</h2>
    <p>{note.lead}</p>
    {note.detail.split("\n\n").map(paragraph => <p key={paragraph}>{paragraph}</p>)}
    <div className={styles.references}>{note.links.map(([publisher, url]) =>
      <a key={url} href={url} target="_blank" rel="noopener noreferrer">{publisher}<ArrowUpRight size={15} aria-hidden="true" /></a>)}</div>
  </section>;
}

export function SourcePublication({ value, correction = false }: { value?: string; correction?: boolean }) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const text = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(date);
  return <time className={styles.date} dateTime={value}>
    <span className={styles.hidden}>{correction ? "정정" : "원문 보도"} </span>{text} (한국 시간)
  </time>;
}

export function citedLinks(story: Story) {
  const byUrl = new Map<string, Set<string>>();
  for (const claim of articleEvidence(story)) {
    for (const source of claim.sources) {
      const url = safeNewsUrl(source?.url);
      if (!url) continue;
      const sentences = byUrl.get(url) ?? new Set<string>();
      sentences.add(claim.statement.trim());
      byUrl.set(url, sentences);
    }
  }
  return byUrl;
}

export function SourceSentences({ cited, url, publisher }: {
  cited: ReturnType<typeof citedLinks>; url: string; publisher: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const sentences = cited.get(url);
  if (!sentences?.size) return null;
  return <details className={styles.bySource} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>
      <span className={styles.hidden}>{publisher || new URL(url).hostname} </span>
      이 원문을 인용한 문장 {sentences.size}개 <ChevronDown size={16} aria-hidden="true" />
    </summary>
    {expanded && <ul>{[...sentences].map(sentence => <li key={sentence}>{sentence}</li>)}</ul>}
  </details>;
}

export function PreviousCoverage({ story, date }: { story: Story; date?: string }) {
  const items = earlierEditions(story, date);
  if (!items.length) return null;
  return <section className={styles.past} data-reading-section="이전 보도">
    <h2>앞서 다룬 이야기</h2>
    <ol>{items.map(item => <li key={item.id}>
      <a href={`?date=${item.date}&story=${item.id}#news-${item.id}`} target="_blank" rel="noopener noreferrer">
        <time dateTime={item.date}>{Number(item.date.slice(5, 7))}월 {Number(item.date.slice(8))}일 발행</time>
        <span>{item.title}<span className={styles.hidden}> (새 탭)</span></span>
        <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    </li>)}</ol>
  </section>;
}

export function articleDate(dateLabel: string, date?: string) {
  return date && /^\d{4}-/.test(date) && !dateLabel.includes(date.slice(0, 4))
    ? date.slice(0, 4) + "년 " + dateLabel : dateLabel;
}

export function articleImage(story: Story) {
  return newsPhotoUrl(story.imageUrl);
}

export function SourceRole({ cited, url }: { cited: ReturnType<typeof citedLinks>; url: string }) {
  return <small className={styles.sourceRole} data-cited={cited.has(url)}>{cited.has(url) ? "문장 근거" : "관련 보도"}</small>;
}

const formatWon = (value: number) => value.toLocaleString("ko-KR") + "원";

export function readingExample(story: Story) {
  return transitExample(story, corroboratedStatements(story));
}

export function ReadingGuide({ story, example }: { story: Story; example?: ReturnType<typeof readingExample> }) {
  const term = relatedGlossaryTerm(story);
  const note = explainHeadline(story);
  const question = readerQuestion(story);
  if (!note && !term && !example && !question) return null;
  return <aside className={styles.guide} aria-label="기사 해설"
    data-reading-section={example ? "환급 계산 예시" : question?.heading ?? term?.name ?? note?.heading}>
    {example && <div>
      <h2><MessageCircleQuestion size={21} aria-hidden="true" />얼마나 돌려받을 수 있나요?</h2>
      <p>예를 들어 한 달에 {formatWon(example[2].spending)}을 쓰면 기준보다 {formatWon(example[2].excess)}을 더 쓴 셈이에요. 이 중 {formatWon(example[2].refund)}을 추가로 돌려받아요.</p>
      <table className={styles.example}>
        <caption className={styles.hidden}>월 교통비에 따른 추가 환급 계산 예시</caption>
        <thead><tr><th scope="col">월 교통비</th><th scope="col">초과분</th><th scope="col">추가 환급</th></tr></thead>
        <tbody>{example.map(row => <tr key={row.spending}>
          <th scope="row"><span aria-hidden="true">월 교통비</span>{formatWon(row.spending)}</th>
          <td><span aria-hidden="true">초과분</span>{formatWon(row.excess)}</td>
          <td><span aria-hidden="true">추가 환급</span>{formatWon(row.refund)}</td>
        </tr>)}</tbody>
      </table>
      <p className={styles.exampleNote}>기사에 나온 기준과 상한만 적용한 예시예요. 실제 환급액은 세부 조건에 따라 달라질 수 있어요.</p>
    </div>}
    {note && <div><h2><MessageCircleQuestion size={21} aria-hidden="true" />{note.heading}</h2><p>{note.text}</p></div>}
    {question && <div>
      <h2><MessageCircleQuestion size={21} aria-hidden="true" />{question.heading}</h2>
      <p>{question.answer}</p>
      <a href={question.url} target="_blank" rel="noopener noreferrer">{question.publisher} 설명 <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>}
    {term && <div>
      <h2><BookOpen size={19} aria-hidden="true" />{term.name}</h2>
      <p>{term.explanation}</p>
      <a href={term.url} target="_blank" rel="noopener noreferrer">{term.publisher} 설명 <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>}
  </aside>;
}

export function linkedClaims(story: Story) {
  return articleEvidence(story).flatMap(claim => {
    const sources = claim.sources.flatMap(source => {
      const href = safeNewsUrl(source?.url);
      return href ? [{ href, name: source.publisher || new URL(href).hostname, publishedAt: source.publishedAt }] : [];
    });
    return sources.length && claim.statement.trim() ? [{ text: claim.statement.trim(), sources }] : [];
  });
}

export function ClaimDetails({ story, claims, supplemental, label }: {
  story: Story; claims: ReturnType<typeof linkedClaims>; supplemental: string[]; label: string;
}) {
  if (!claims.length && !supplemental.length) return null;
  return <details className={styles.evidence} open={showAdditionalFigures(story)}
    data-reading-section={claims.length ? "문장별 근거" : "함께 언급된 내용"}>
    <summary>{label}<ChevronDown size={19} aria-hidden="true" /></summary>
    {claims.length > 0 && <>
      <p className={styles.caption}>문장 아래의 매체명을 누르면 해당 보도가 열려요. 여러 매체가 같은 취재 내용을 인용했을 수도 있어요.</p>
      <ol>{claims.map(({ text, sources }, index) => <li id={"claim-" + index} tabIndex={-1} key={index}>
        <p>{text}</p>
        <div>{sources.map(({ href, name }, i) =>
          <a key={i} href={href} target="_blank" rel="noopener noreferrer">{name}<ArrowUpRight size={15} aria-hidden="true" /></a>)}</div>
      </li>)}</ol>
    </>}
    {supplemental.length > 0 && <section>
      <h2>원문에 함께 언급된 내용</h2>
      {supplemental.map(text => <p key={text}>{text}</p>)}
    </section>}
  </details>;
}
