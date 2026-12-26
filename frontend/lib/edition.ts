import type { Briefing, Story } from "./briefing";

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const issueFormatter = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric", month: "long", day: "numeric", weekday: "long", timeZone: "UTC",
});

export function issueDateInKorea(now = new Date()): string {
  return new Date(now.getTime() + KST).toISOString().slice(0, 10);
}

// Issued dates are calendar values. Arithmetic on a UTC day keeps them stable
// in browsers outside Korea, including on local daylight-saving boundaries.
export function coverageDate(date: string): string {
  return new Date(Date.parse(date + "T00:00:00Z") - DAY).toISOString().slice(0, 10);
}

export function formatIssueDate(date: string): string {
  return issueFormatter.format(Date.parse(date + "T00:00:00Z"));
}

export function nextAlert(now = new Date()): Date {
  const slot = new Date(issueDateInKorea(now) + "T07:30:00Z");
  if (slot.getTime() <= now.getTime() + KST) slot.setUTCDate(slot.getUTCDate() + 1);
  while ([0, 6].includes(slot.getUTCDay())) slot.setUTCDate(slot.getUTCDate() + 1);
  return new Date(slot.getTime() - KST);
}

export function nextAlertLabel(now = new Date()): string {
  const date = issueDateInKorea(nextAlert(now));
  const label = formatIssueDate(date);
  return (date.slice(0, 4) === issueDateInKorea(now).slice(0, 4) ? label.slice(6) : label) + " 오전 7시 30분";
}

export function issueNotice(date: string, now = new Date()): string {
  if (date >= issueDateInKorea(now)) return "";
  const korea = new Date(now.getTime() + KST);
  if ([0, 6].includes(korea.getUTCDay())) return "주말에는 발행과 알림을 쉬어요. 최근 발행한 뉴스입니다.";
  if (korea.getUTCHours() * 60 + korea.getUTCMinutes() < 450) return "새 발행 전입니다. 최근 발행한 뉴스입니다.";
  return "새 발행이 늦어지고 있어요. 최근 발행한 뉴스입니다.";
}

export type ReaderMode = "delivery" | "briefing";

export function storyHref(date: string, id: number, mode: ReaderMode = "briefing"): string {
  const route = mode === "delivery" ? "/briefing/delivery/" : "/briefing/";
  return route + "?date=" + encodeURIComponent(date) + "&story=" + id + "#news-" + id;
}

// The server selects the lead group before reader preferences are applied.
// Older cached editions do not have this field. Never pad an explicit empty
// selection with unverified headlines just to reach three.
export function coreStories(briefing: Briefing): Story[] {
  const byId = new Map(briefing.stories.map(story => [story.id, story]));
  const ids = briefing.coreStoryIds ?? briefing.stories
    .filter(story => story.verificationStatus === "VERIFIED" ||
      (story.verificationStatus === "DEVELOPING" && !/\d/.test(story.title) &&
       story.claims?.some(claim => claim.sources?.length >= 2)))
    .map(story => story.id);
  return Array.from(new Set(ids)).map(id => byId.get(id))
    .filter((story): story is Story => !!story && !!story.title.trim())
    .slice(0, 3);
}
