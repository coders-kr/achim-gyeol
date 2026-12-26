import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cachedLiveBriefing, distinctText, editionSourceCount, filterEditionStories, fragmentStoryId, parseLiveBriefing, newsPhotoUrl, readingOrder, readingSettings, safeNewsUrl, storyLead, validEditionDate } from '../lib/daily-letter.ts';

const story = { id: 9, category: '스포츠', title: '검사 기사', summary: '첫 문장입니다. 전체 맥락도 남습니다.', sources: [{ publisher: '검사 출처', url: 'https://example.com/news' }] };
const edition = { id: 7, dateLabel: '11월 4일 수요일', briefingDate: '2026-11-04', productionReady: true, stories: [story] };

test('live editions keep every story, complete prose, optional images and missing sports', () => {
  const many = { ...edition, stories: Array.from({ length: 29 }, (_, index) => ({ ...story, id: index + 1, category: '경제' })) };
  assert.deepEqual(parseLiveBriefing(many), many);
  assert.equal(parseLiveBriefing({ ...edition, stories: [] }).stories.length, 0);
});
test('malformed editions fail rather than turning into demo news', () => {
  for (const value of [null, {}, { ...edition, stories: null }, { ...edition, stories: [story, story] }, { ...edition, stories: [{ ...story, sources: [{}] }] }]) assert.throws(() => parseLiveBriefing(value));
});
test('cached fallback requires a genuine dated production edition', () => {
  assert.deepEqual(cachedLiveBriefing(JSON.stringify(edition)), edition);
  for (const value of ['bad', null, JSON.stringify({ ...edition, productionReady: false }), JSON.stringify({ ...edition, briefingDate: '2026-02-30' }), JSON.stringify({ ...edition, stories: [] })]) assert.equal(cachedLiveBriefing(value), null);
});
test('source and image URLs reject scripts, credentials and malformed values', () => {
  assert.equal(safeNewsUrl('https://example.com/a'), 'https://example.com/a');
  for (const value of ['javascript:alert(1)', 'data:text/html,test', 'https://name:password@example.com', '//example.com/a', '/local', 'bad']) assert.equal(safeNewsUrl(value), null);
});
test('calendar dates are validated, not normalized to a different day', () => {
  assert.equal(validEditionDate('2026-11-04'), true);
  assert.equal(validEditionDate('2024-02-29'), true);
  for (const value of ['2026-02-29', '2026-02-30', '2026-13-01', '../today', '2026-1-1', '']) assert.equal(validEditionDate(value), false);
});
test('lead is short but full original summary is not mutated', () => {
  assert.equal(storyLead(story), '첫 문장입니다.');
  assert.equal(storyLead({ ...story, oneLineSummary: '한 줄 핵심' }), '한 줄 핵심');
  assert.equal(story.summary, '첫 문장입니다. 전체 맥락도 남습니다.');
  assert.equal(distinctText('같은 내용', '같은\n내용'), false);
  assert.equal(distinctText('추가 맥락', '요약'), true);
});
test('a corrected summary replaces the old lead in reading and search', () => {
  const revised = { ...story, oneLineSummary: '참가자는 87명입니다.', summary: '참가자는 42명입니다.', corrections: [{ reason: '집계 정정' }] };
  assert.equal(storyLead(revised), revised.summary);
  const search = query => filterEditionStories([revised], { query, category: '', order: 'edition' });
  assert.deepEqual(search('87명'), []);
  assert.deepEqual(search('42명'), [revised]);
});
test('source rank counts different linked domains and not copied URLs or subdomains', () => {
  const sources = ['https://www.paper.co.kr/news/1', 'https://m.paper.co.kr/news/2', 'https://another.co.kr/news', 'javascript:alert(1)'].map(url => ({ url, publisher: '출처' }));
  assert.equal(editionSourceCount({ ...story, sources }), 2);
  assert.equal(editionSourceCount({ ...story, sources, sourceCount: 99 }), 2);
  assert.equal(editionSourceCount({ ...story, sources, sourceCount: 2 }), 2);
});
test('search and source sorting operate on the full edition without changing its original order', () => {
  const stories = Array.from({ length: 27 }, (_, index) => ({ ...story, id: index + 1, category: '경제' }));
  const final = { ...story, id: 28, category: 'e스포츠', title: 'LCK 결승전', sources: [{ publisher: 'A', url: 'https://a.example/story' }, { publisher: 'B', url: 'https://b.example/story' }] };
  stories.push(final);
  assert.deepEqual(filterEditionStories(stories, { category: 'e스포츠', query: '  ｌｃｋ 결승 ', order: 'edition' }), [final]);
  assert.equal(filterEditionStories(stories, { category: '', query: '', order: 'sources' })[0].id, 28);
  assert.equal(filterEditionStories(stories, { category: '', query: '', order: 'edition' }).length, 28);
  assert.equal(stories[0].id, 1);
});
test('shared story fragments use positive safe integer IDs', () => {
  assert.equal(fragmentStoryId('#news-928'), 928);
  for (const value of ['', '#mail-contents', '#news-0', '#news--2', '#news-9007199254740992', '#news-%ZZ']) assert.equal(fragmentStoryId(value), null);
});
test('a photo must be distinct from a publisher logo or a default share image', () => {
  for (const url of [
    'https://mois.go.kr/images/og_logo.jpg',
    'https://img.khan.co.kr/spko/company/Khan_CI_180212.jpg',
    'https://www.example.com/logo/brand.png?width=640',
    'https://www.example.com/share_default.png',
    'https://www.example.com/ogimage.jpg',
    'https://www.example.com/logo%5F01.jpg',
    'https://www.example.com/missing/%',
    'javascript:alert(1)',
  ]) assert.equal(newsPhotoUrl(url), null);
  const photo = 'https://www.example.com/news/2026-12-25/file-2026.webp';
  assert.equal(newsPhotoUrl(photo), photo);
});

test('reading settings gracefully handle unavailable or corrupt device data', () => {
  for (const stored of [null, '{', '[]', 'null', '{"categories":"정책","digestSize":"other"}']) {
    assert.deepEqual(readingSettings(stored), { categories: [], digestSize: 'standard' });
  }
  const options = readingSettings('{"categories":["생활",4,"사회"],"digestSize":"deep"}');
  assert.deepEqual(options, { categories: ['생활','사회'], digestSize: 'deep' });
  const articles = ['테크', '정책', '경제', '문화', '사회', '금융', '생활'].map((category,id) => ({...story, id, category}));
  const sorted = readingOrder(articles, [articles[3], articles[0], articles[1]], options.categories);
  assert.equal(sorted.personalized, true);
  assert.deepEqual(sorted.stories.map(item => item.id), [3,0,1,4,6,2,5]);
  assert.deepEqual(articles.map(item => item.id), [0,1,2,3,4,5,6]);
});

test('both routes use the live reader with dated links and a common report form', async () => {
  const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
  const [reader, index, data, css, articleCss] = await Promise.all([
    'components/ReceivedBriefing.tsx', 'components/NewsEditionIndex.tsx', 'lib/use-received-edition.ts',
    'components/ReceivedBriefing.module.css', 'components/ArticleBody.module.css',
  ].map(source));
  assert.match(await source('app/briefing/page.tsx'), /DailyBriefingLetter/);
  assert.match(await source('components/DailyBriefingLetter.tsx'), /ReceivedBriefing mode="briefing"/);
  assert.match(await source('app/briefing/delivery/page.tsx'), /ReceivedBriefing/);
  assert.doesNotMatch(reader + index + data, /demoBriefing|archive-fixture|dangerouslySetInnerHTML/);
  assert.ok(data.includes('/api/briefings/today'));
  assert.ok(reader.includes('/interest'));
  assert.match(reader, /<ReportIssue /);
  assert.match(reader, /useStoryMetadata/);
  assert.match(reader, /<ArticleBody /);
  assert.match(index, /storyHref/);
  assert.match(articleCss, /\.photo img\s*\{[^}]*height: auto;[^}]*object-fit: contain/);
  assert.doesNotMatch(articleCss + css, /line-clamp|text-overflow:\s*ellipsis/);
});
