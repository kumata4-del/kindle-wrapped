import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFiles } from '../src/core/load.js';
import { GETA, maskNames } from '../src/core/mask.js';
import { PERSONA_KEYS, personaOf } from '../src/core/persona.js';
import { shareText } from '../src/core/share.js';
import { analyze, percent, yearsOf } from '../src/core/stats.js';
import { NO_TITLE } from '../src/core/titles.js';
import { SAMPLES } from '../src/samples/index.js';
import { drawPoster } from '../src/poster.js';
import { buildSlides } from '../src/story/slides.js';
import { THEMES } from '../src/themes.js';
import { makeKindleZip } from './fixtures.js';

const book = (over) => ({ id: '1', title: '本', authors: [], genre: '', y: 0, m: 0, d: 0, h: -1, star: 0, read: false, pages: 0, ...over });
const hira = (i) => String.fromCharCode(0x3042 + (i % 80)) + String.fromCharCode(0x3042 + (Math.floor(i / 80) % 80));

/** 癖の無い本棚。奇数の月だけに、時刻も曜日も散らして買う。over で癖をつける */
const shelf = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => book({
  id: String(i), title: `本${hira(i)}`, authors: [`著者${hira(i)}`], genre: ['小説・文芸', 'エッセイ'][Math.floor(i / 2) % 2],
  y: 2024 + (i % 2), m: 1 + (i % 6) * 2, d: 1 + ((i * 5) % 28), h: (i * 7) % 24, ...over(i),
}));
/** 2024 年の奇数の月から、土日だけ（または平日だけ）を選んで順に回る */
const days2024 = (isWeekend) => {
  const days = Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)))
    .filter((t) => t.getUTCMonth() % 2 === 0 && (t.getUTCDay() % 6 === 0) === isWeekend)
    .map((t) => ({ y: 2024, m: t.getUTCMonth() + 1, d: t.getUTCDate() }));
  return (i) => days[(i * 7) % days.length];
};
const [weekend, weekday] = [days2024(true), days2024(false)];
const ten = ['ミステリー', '哲学・思想', '科学・数学', '料理・グルメ', '歴史・地理', 'マンガ', '心理学', '旅行・紀行', '投資・お金', 'エッセイ'];

const LIBRARIES = {
  kaiyu: shelf(120, (i) => ({ h: i % 4 ? [22, 23, 0, 1, 2, 3][i % 6] : 12 + (i % 9), genre: ten[i % 7] })),
  library: shelf(620, (i) => ({ y: 2024 + (Math.floor(i / 168) % 2), d: 1 + (Math.floor(i / 6) % 28) })),
  spree: shelf(120, (i) => (i % 3 ? { y: 2024, m: 1 + (Math.floor(i / 20) % 6) * 2, d: 11 } : {})),
  finisher: shelf(100, (i) => (i < 80 ? { title: `長い物語${hira(i % 8)} ${Math.floor(i / 8) + 1}` } : {})),
  patron: shelf(100, (i) => (i < 40 ? { authors: ['芹沢いろは'] } : {})),
  driller: shelf(100, (i) => (i < 90 ? { genre: '科学・数学' } : {})),
  explorer: shelf(100, (i) => ({ genre: ten[i % 10] })),
  owl: shelf(100, (i) => ({ h: [22, 23, 0, 1, 2, 3][i % 6] })),
  dawn: shelf(100, (i) => (i % 2 ? { h: 4 + (i % 3) } : {})),
  commuter: shelf(100, (i) => ({ ...weekday(i), h: [7, 8, 9, 17, 18, 19][Math.floor(i / 2) % 6] })),
  lunch: shelf(100, (i) => (i % 3 ? { h: 11 + (i % 3) } : {})),
  weekender: shelf(100, (i) => weekend(i)),
  strict: shelf(100, (i) => ({ star: i === 0 ? 5 : 3 })),
  generous: shelf(100, (i) => ({ star: i % 5 ? 5 : 4 })),
  tsundoku: shelf(100, (i) => ({ read: i < 5 })),
  ironman: shelf(100, () => ({ read: true })),
  rising: shelf(100, (i) => (i < 15 ? { y: 2024 } : { y: 2025 })),
  season: shelf(100, (i) => (i % 3 ? { m: 7 + (i % 2) } : {})),
  steady: shelf(120, (i) => ({ y: 2024 + (Math.floor(i / 12) % 2), m: 1 + (i % 12) })),
  wander: shelf(60),
};

const SPARSE = {
  何も無い: [],
  書名だけ: [book({ title: '最初の本' }), book({ id: '2', title: '次の本' })],
  年だけ: shelf(20, () => ({ m: 0, d: 0, h: -1 })),
  月まで: shelf(20, () => ({ d: 0, h: -1 })),
  日付だけ: shelf(20, () => ({ h: -1 })),
  一冊: [book({ authors: ['乙'], y: 2026, m: 5, d: 5, h: 23, star: 5, genre: 'SF・ファンタジー' })],
  日付が混ざる: [...shelf(10), ...shelf(10, (i) => ({ id: `x${i}`, y: 0, m: 0, d: 0, h: -1 }))],
  著者なし: shelf(20, () => ({ authors: [], genre: '' })),
};

/** 数の入れ物の中に NaN や Infinity が無いこと */
function assertFinite(value, path = 'stats') {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} = ${value}`);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) assertFinite(v, `${path}.${k}`);
}
/** 期間を変えながら、集計から画面と紹介文までを通す */
function* views(books) {
  const all = analyze(books);
  for (const period of ['all', ...yearsOf(books)]) {
    const stats = period === 'all' ? all : analyze(books, period);
    const persona = personaOf(stats, period === 'all' ? undefined : all);
    yield { period, stats, persona, slides: buildSlides(stats, persona) };
  }
}
const markup = (slides) => slides.map((s) => String(s.body ?? '')).join('\n');

test('年別に切り替えると、その年の本だけを数える', () => {
  const books = [
    book({ id: 'a', y: 2023, m: 12, d: 31, h: 23 }), book({ id: 'b', y: 2024, m: 1, d: 1, h: 0 }),
    book({ id: 'c', y: 2024, m: 1, d: 1, h: 0 }), book({ id: 'd', y: 2024, m: 6, d: 2, h: 9 }), book({ id: 'e' }),
  ];
  assert.deepEqual(yearsOf(books), [2023, 2024]);
  const [all, y2023, y2024] = [analyze(books), analyze(books, 2023), analyze(books, 2024)];
  assert.deepEqual([all.total, y2023.total, y2024.total], [5, 1, 3]);
  assert.deepEqual(all.timeline.bars.map((b) => [b.label, b.n]), [['2023年', 1], ['2024年', 3]]);
  assert.equal(all.timeline.best.label, '2024年');
  assert.equal(y2024.timeline.unit, 'month');
  assert.deepEqual(y2024.timeline.bars.map((b) => b.n), [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([y2024.timeline.topDay.label, y2024.timeline.topDay.dow, y2024.timeline.topDay.n], ['2024年1月1日', '月', 2]);
  // 読書歴は 2023年12月〜2024年6月。2024 年だけなら 1〜6 月の 6 ヶ月
  assert.deepEqual([all.span.text, all.span.label, y2024.span.text, y2024.span.label], ['7ヶ月', '2023–2024年', '6ヶ月', '2024年']);
  assert.equal(y2024.perMonth, 0.5);
});

test('年別の数字は、その年の本だけを集計したものと同じになる', () => {
  const pick = ({ total, stack, rhythm, genres, authors, stars, series, read }) => ({ total, stack, rhythm, genres, authors, stars, series, read });
  for (const { id, load } of SAMPLES) {
    const books = load();
    for (const y of yearsOf(books)) assert.deepEqual(pick(analyze(books, y)), pick(analyze(books.filter((b) => b.y === y), y)), `${id} ${y}`);
  }
});

test('Kindle.zip の UTC の日時が、日本時間の時間帯と曜日で集計に出る', async () => {
  const books = await loadFiles([new File([makeKindleZip()], 'Kindle.zip')]);
  const { rhythm, timeline } = analyze(books);
  // 2023-12-31T15:30Z は日本では 2024 年元日の 0 時、2020-02-28T16:00Z は 29 日の 1 時
  assert.equal(rhythm.hours[0], 1);
  assert.equal(rhythm.hours[1], 1);
  assert.equal(rhythm.hours[15], 0);
  assert.equal(timeline.grid.at(-1).y, 2024);
  assert.equal(timeline.grid.at(-1).months[0], 1);
  assert.equal(rhythm.hours.reduce((a, b) => a + b), 9);
});

test('著者は主著者だけを数え、★5・シリーズ・読了を正しく集める', () => {
  const books = [
    ...[1, 2, 3].map((v) => book({ id: `s${v}`, title: `長い物語 ${v}`, authors: ['芹沢いろは', '訳者'], star: v === 1 ? 5 : 3, read: v < 3, genre: 'ミステリー' })),
    book({ id: 'x', title: '別の本', authors: ['乙'], star: 5, genre: 'エッセイ' }),
  ];
  const s = analyze(books);
  assert.deepEqual(s.authors.top.map((a) => [a.name, a.n, a.work]), [['芹沢いろは', 3, '長い物語シリーズ'], ['乙', 1, '別の本']]);
  assert.equal(s.authors.unique, 2);
  assert.deepEqual([s.stars.dist, s.stars.five, s.stars.rated, s.stars.share], [[0, 0, 2, 0, 2], 2, 4, 0.5]);
  assert.deepEqual(s.series, { list: [{ name: '長い物語', author: '芹沢いろは', n: 3 }], books: 3 });
  // 上下巻の前にある数字は、巻数のことも名前の一部のこともある
  const parts = (...titles) => analyze(titles.map((title, i) => book({ id: `${i}`, title }))).series.list.map((x) => [x.name, x.n]);
  assert.deepEqual(parts('灯台47（上）', '灯台47（下）'), [['灯台47', 2]]);
  assert.deepEqual(parts('灯台1（上）', '灯台1（下）', '灯台2（上）'), [['灯台', 3]]);
  assert.deepEqual(parts('Harbor Vol.2（上）', 'Harbor Vol.2（下）'), [['Harbor 2', 2]]);
  assert.equal(s.read.share, 0.5);
  assert.deepEqual(s.genres.list.map((g) => [g.name, g.share]), [['ミステリー', 0.75], ['エッセイ', 0.25]]);
});

test('★5の 1 位は並んでいれば決めず、日付の無い★5を「最近」にしない', () => {
  const loved = (id, over) => book({ id, title: `本${id}`, star: 5, ...over });
  const { stars } = analyze([loved('a', { authors: ['甲'], y: 2024, m: 1, d: 1 }), loved('b', { authors: ['乙'], y: 2025, m: 1, d: 1 }), loved('c', {})]);
  assert.deepEqual([stars.author, stars.genre, stars.picks], [null, null, ['本b', '本a']]);
  assert.deepEqual(analyze([loved('c', {})]).stars.picks, []);
  const lost = [loved('a', { authors: ['甲'], y: 2024, m: 1, d: 1 }), loved('b', { authors: ['甲'], y: 2024, m: 1, d: 1, title: NO_TITLE })];
  for (const books of [lost, lost.toReversed()]) {
    const s = analyze(books);
    assert.deepEqual([s.stars.picks, s.authors.top[0].work, s.timeline.topDay.titles, s.timeline.topDay.n], [['本a'], '本a', ['本a'], 2]);
  }
  const work = (...titles) => analyze(titles.map((title, i) => book({ id: String(i), title, authors: ['甲'] }))).authors.top[0].work;
  assert.equal(work('灯台シリーズ 1', '灯台シリーズ 2'), '灯台シリーズ');
  assert.equal(work('灯台シリーズ1（上）', '灯台シリーズ1（下）'), '灯台シリーズ1');
  assert.equal(work('灯台 1', '灯台 2'), '灯台シリーズ');
});

test('ページ数があれば厚みに使い、無ければ標準の厚みで積む', () => {
  assert.equal(analyze([book({ pages: 400 }), book({ id: '2' })]).stack.meters, (20 + 15) / 1000);
});

test('時間帯の呼び名は、いちばん偏っているところから決まる', () => {
  const type = (over) => analyze(shelf(70, over)).rhythm.type;
  assert.equal(type(), '24時間いつでも派');
  assert.equal(type((i) => ({ h: [22, 23, 0, 1][i % 4] })), '深夜のポチり魔');
  assert.equal(type((i) => ({ h: 5 + (i % 2) })), '夜明けの一番客');
  assert.equal(type((i) => ({ ...weekday(i), h: i % 2 ? 8 : 18 })), '通勤タイム派');
  assert.equal(type(() => ({ h: 10 })), '午前中のひと息派');
  assert.equal(type(() => ({ h: 12 })), '昼休みハンター');
  assert.equal(type(() => ({ h: 15 })), '昼下がりのんびり派');
  assert.equal(type(() => ({ h: 20 })), '夕食後のお楽しみ派');
  assert.equal(type((i) => weekend(i)), '週末まとめ買い派');
  assert.equal(type((i) => ({ h: i % 2 ? 11 : (i * 5) % 24 })), '昼休みハンター');
  assert.equal(type(() => ({ h: -1 })), '曜日を選ばない派');
  assert.equal(type((i) => ({ h: -1, ...(i % 2 && { y: 2024, m: 5, d: 1 + 7 * (i % 5) }) })), '水曜日の常連');
  // 月曜と水曜だけに 35 冊ずつ。どちらの常連とも、曜日を選ばないとも言えない
  assert.equal(type((i) => ({ h: -1, y: 2024, m: 7, d: (i % 2 ? 1 : 3) + 7 * (i % 4) })), '夏休み読書派');
  assert.equal(type((i) => ({ h: -1, d: 0, m: 1 + (i % 12) })), '季節を選ばない派');
  assert.equal(type((i) => ({ h: -1, d: 0, m: 1 + (i % 2) })), '冬ごもり派');
  // 春と秋だけに 35 冊ずつ
  assert.equal(type((i) => ({ h: -1, d: 0, m: i % 2 ? 5 : 10 })), '気の向くまま派');
});

test('称号: 20 種すべてに、当てはまる本棚がある', () => {
  assert.deepEqual(Object.keys(LIBRARIES), PERSONA_KEYS);
  const got = Object.fromEntries(Object.entries(LIBRARIES).map(([key, books]) => [key, personaOf(analyze(books)).key]));
  assert.deepEqual(got, Object.fromEntries(PERSONA_KEYS.map((key) => [key, key])));
});

test('称号: 同じ本棚なら並び順によらず同じ。文は 1 つも欠けない', () => {
  for (const [key, books] of Object.entries(LIBRARIES)) {
    const persona = personaOf(analyze(books));
    assert.deepEqual(personaOf(analyze(books)), persona);
    assert.equal(personaOf(analyze([...books].reverse())).key, key);
    assert.equal(persona.name.length, 2);
    assert.ok(persona.lead && persona.body, key);
    for (const [label, value] of persona.facts) assert.ok(label && value && !/NaN|undefined|null|Infinity/.test(value), `${key}: ${label} ${value}`);
  }
});

test('称号: 読了印が少ないだけでは、ほかの癖を押しのけない', () => {
  assert.equal(personaOf(analyze(LIBRARIES.owl.map((b, i) => ({ ...b, read: i < 5 })))).key, 'owl');
});

test('称号: 少ない記録や暦の都合から、癖を決めつけない', () => {
  const titleOf = (books, period) => personaOf(analyze(books, period), period && analyze(books));
  const inMonth = (t, n) => Array.from({ length: n }, (_, i) => book({ id: `${t}-${i}`, title: `本${t}${hira(i)}`, y: Math.floor(t / 12), m: (t % 12) + 1, d: 1 + i }));
  // 2024 年 9 月から 2026 年 6 月まで、毎月 5 冊ずつ
  const flat = Array.from({ length: 22 }, (_, i) => inMonth(2024 * 12 + 8 + i, 5)).flat();
  for (const y of [2024, 2026]) assert.notEqual(titleOf(flat, y).key, 'season', `${y}`);
  // 前半が 0 冊なら、前半の何倍かは言えない
  const late = [...inMonth(2024 * 12, 10), ...[6, 7, 8, 9, 10, 11].flatMap((m) => inMonth(2025 * 12 + m, 5))];
  assert.doesNotMatch(JSON.stringify(titleOf(late, 2025)), /倍/);
  for (const [key, books] of Object.entries({
    library: inMonth(2022 * 12 + 11, 17), // 1 か月だけの記録で 17 冊
    finisher: shelf(60, (i) => ({ title: `物語${hira(i >> 1)} ${(i % 2) + 1}` })), // どれも 2 巻まで
    patron: shelf(14, (i) => (i < 2 ? { authors: ['芹沢いろは'] } : {})),
    generous: shelf(300, (i) => ({ star: i < 15 ? 5 : i < 20 ? 3 : 0 })), // 300 冊のうち 20 冊しか評価していない
    weekender: shelf(100, (i) => (i % 9 < 5 ? weekend(i) : weekday(i))), // 平日にも 4 割以上買っている
    steady: LIBRARIES.steady.filter((b) => b.y !== 2025 || b.m !== 8), // 1 冊も買わなかった月がある
  })) assert.notEqual(titleOf(books).key, key, key);
});

test('称号: 年別では、ふだんより強く出た癖を選ぶ', () => {
  // どの年も深夜に買い、2025 年だけ 1 人の著者に入れ込んだ
  const books = shelf(200, (i) => ({ h: [22, 23, 0, 1, 2, 3][i % 6], ...(i % 2 && i < 120 && { authors: ['芹沢いろは'] }) }));
  const all = analyze(books);
  assert.equal(personaOf(all).key, 'owl');
  assert.equal(personaOf(analyze(books, 2024), all).key, 'owl');
  assert.equal(personaOf(analyze(books, 2025), all).key, 'patron');
});

test('欠けたデータでも、全期間・年別のすべての画面が崩れずに出る', () => {
  for (const [name, books] of Object.entries({ ...SPARSE, ...LIBRARIES })) {
    for (const { period, stats, persona, slides } of views(books)) {
      const where = `${name} ${period}`;
      assertFinite(stats, where);
      const html = markup(slides);
      assert.doesNotMatch(html, /undefined|NaN|Infinity|null|\[object/, where);
      assert.deepEqual([slides[0].key, slides.at(-2).key, slides.at(-1).key], ['open', 'title', 'share'], where);
      const text = shareText(stats, persona, false);
      assert.doesNotMatch(text, /undefined|NaN|Infinity|null/, where);
    }
  }
});

test('スライドは、データがあるものだけが決まった順に並ぶ', () => {
  const keys = (books) => [...views(books)][0].slides.map((s) => s.key);
  for (const { id, load } of SAMPLES) assert.deepEqual(keys(load()), ['open', 'history', 'rhythm', 'genres', 'authors', 'stars', 'title', 'share'], id);
  assert.deepEqual(keys(SPARSE.書名だけ), ['open', 'title', 'share']);
  assert.deepEqual(keys(SPARSE.年だけ), ['open', 'history', 'genres', 'authors', 'title', 'share']);
  // ★が無ければ、代わりにシリーズの棚を出す
  assert.deepEqual(keys(LIBRARIES.finisher), ['open', 'history', 'rhythm', 'genres', 'authors', 'series', 'title', 'share']);
});

test('文は、同数の 1 位や 1 冊だけのときも事実と合う', () => {
  const text = (books, key, period) => {
    const stats = analyze(books, period);
    const { body } = buildSlides(stats, personaOf(stats)).find((s) => s.key === key);
    return String(body).replace(/<[^>]*>/g, '');
  };
  const months = (list) => list.map((m, i) => book({ id: String(i), title: `本${hira(i)}`, y: 2025, m, d: 3 + i }));
  assert.match(text(months([4]), 'open'), /^\s*2025年4月にあなたの/);
  assert.match(text(months([4, 9]), 'open'), /2025年4月から2025年9月までに/);
  assert.match(text(months([4, 9]), 'history'), /1冊ずつ\s*どの月も、多くて1冊です。/);
  assert.match(text(months([4, 4, 9, 9, 10]), 'history'), /4月\s*この月だけで2冊。同じ冊数の月が、ほかに1つあります。/);
  assert.match(text(months([4, 4]), 'history'), /記録のある本は、すべてこの月のものです。/);
  assert.match(text(months([4, 4, 9]), 'history'), /全体の67%/);
  assert.match(text([...months([4, 4, 9]), book({ id: 'x', title: '日付なし' })], 'history'), /全体の50%/);

  // 全体の 1 位はミステリー、最初と最後の年の 1 位は SF
  const moved = [[2023, 'SF・ファンタジー', 3], [2024, 'ミステリー', 9], [2025, 'SF・ファンタジー', 3]]
    .flatMap(([y, genre, n]) => Array.from({ length: n }, (_, i) => book({ id: `${y}${i}`, title: `本${hira(i)}`, y, m: 1, d: 1, genre })));
  assert.match(text(moved, 'genres'), /最後はSF・ファンタジーに戻ってきました。/);
  assert.match(text(moved.filter((b) => b.genre === 'SF・ファンタジー'), 'genres'), /2年とも、SF・ファンタジーが主役です。/);

  const by = (names) => names.map((name, i) => book({ id: String(i), title: `本${hira(i)}`, authors: [name], y: 2025, m: 1, d: 1 }));
  const six = ['甲野', '乙川', '丙山', '丁田', '戊原', '己村'];
  assert.doesNotMatch(text(by(['甲野', '甲野', '乙川']), 'authors'), /なかでも/);
  assert.match(text(by(['甲野', ...six]), 'authors'), /出会った著者は6人。なかでも/);
  assert.match(text(by(six), 'authors'), /6人の本を、1冊ずつ迎えました。\s*出会った著者/);
  assert.doesNotMatch(text(by(six), 'authors') + shareText(analyze(by(six)), { title: '' }, false), /推し/);

  // 1 冊だけの年は、画像と同じく「推し」と呼ばない
  assert.match(text(by(['甲野']), 'authors'), /出会った著者は1人。\s*出会った著者/);
  // 一部の本にしか日付が無い
  const partly = [...months([4, 9]), ...Array.from({ length: 6 }, (_, i) => book({ id: `x${i}`, title: '日付なし' }))];
  assert.doesNotMatch(text(partly, 'open'), /までに/);
  assert.match(text(partly, 'history'), /日付の分かる本は、どの月も、多くて1冊です。/);
  // ほとんど★5の棚でも、光る本の数は文と同じ
  for (const [n, five] of [[6, 4], [15, 10], [70, 65], [100, 90], [100, 100]]) {
    const { body } = buildSlides(analyze(shelf(n, (i) => ({ star: i < five ? 5 : 3 }))), { name: [], facts: [] }).find((s) => s.key === 'stars');
    assert.equal(String(body).match(/class="shelf100[^]*?<\/div>/)[0].match(/<i class="hot"/g).length, five, `${n}冊のうち${five}冊`);
  }
  assert.deepEqual([0, 0.004, 0.005, 0.994, 0.996, 1].map(percent), ['0%', '1%未満', '1%', '99%', '99%', '100%']);

  // 文と赤い棒は同じ曜日を指す。日曜と水曜が 3 冊ずつで並んだら、どちらも指さない
  const january = (days) => days.map((d, i) => book({ id: String(i), title: `本${hira(i)}`, y: 2026, m: 1, d }));
  const rhythmOf = (books) => String(buildSlides(analyze(books), personaOf(analyze(books))).find((s) => s.key === 'rhythm').body);
  const sundays = rhythmOf(january([4, 11, 18, 25, 7, 14, 21, 1, 2, 3, 6]));
  assert.match(sundays, /曜日は日曜日、.*季節は冬だけです。/s);
  assert.match(sundays, /class="bar hot"[^>]*title="日曜日 4冊"/);
  const tied = rhythmOf(january([4, 11, 18, 7, 14, 21, 1, 2, 3, 6]));
  assert.doesNotMatch(tied, /曜日は|class="bar hot"[^>]*曜日/);
  // 同数の季節は、どちらも挙げる
  assert.match(text(months([4, 5, 10, 11, 7]), 'rhythm'), /季節は春と秋が40%ずつで最多です。/);
  assert.match(text(months([1, 4, 7, 10, 1, 4, 7, 10]), 'rhythm'), /季節はどれも25%ずつです。/);
  // 22 時と 23 時が同数
  assert.match(text(shelf(20, (i) => ({ h: 22 + (i % 2) })), 'rhythm'), /いちばん多いのは夜22時台など。/);

  // 500 冊のうち 2 冊だけがシリーズ。12 年で 4 冊
  assert.match(text(shelf(500, (i) => (i < 2 ? { title: `灯台 ${i + 1}` } : { title: `本${i}の話` })), 'series'), /本棚の1%未満を占めています。/);
  assert.doesNotMatch(text([2012, 2015, 2020, 2023].map((y) => book({ id: `${y}`, title: `本${y}`, y, m: 1, d: 1 })), 'open'), /1ヶ月に/);
});

/** まとめ画像に描かれる文字。隣り合う描画は | で区切る */
function drawn(stats, format = 'tall') {
  const words = [];
  const ctx = new Proxy({}, {
    get: (_, key) => (key === 'measureText' ? (s) => ({ width: s.length * 20 }) : key === 'fillText' ? (s) => words.push(s) : () => {}),
    set: () => true,
  });
  drawPoster(ctx, format, { stats, persona: personaOf(stats), theme: THEMES.sumi });
  return words.join('|');
}

test('まとめ画像の文字は、画面と同じ事実を書く', () => {
  const night = SAMPLES[0].load();
  for (const format of ['tall', 'wide']) {
    const stats = analyze(night);
    assert.match(drawn(stats, format), /420\|冊/);
    assert.match(drawn(stats, format), new RegExp(stats.authors.top[0].name));
    assert.doesNotMatch(drawn(maskNames(stats), format), new RegExp(stats.authors.top.map((a) => a.name).join('|')));
  }
  // どの月も 7 冊で、時刻の無い記録
  const even = Array.from({ length: 84 }, (_, i) => book({ id: String(i), title: `本${i}`, authors: [`著者${hira(i)}`], genre: i ? 'マンガ' : 'エッセイ', y: 2024, m: (i % 12) + 1, d: 1 + (i % 28) }));
  assert.doesNotMatch(drawn(analyze(even)), /よく買う季節/);
  assert.doesNotMatch(drawn(analyze(even.filter((b, i) => b.m < 6 || i % 2))), /よく買う季節/); // 春と冬が 21 冊ずつ
  assert.match(drawn(analyze(even.filter((b, i) => [3, 4, 5].includes(b.m) || i % 2))), /よく買う季節\|春/);
  assert.match(drawn(analyze(even)), /出会った著者/);
  const manga = shelf(300, (i) => ({ genre: i ? 'マンガ' : 'エッセイ' }));
  assert.match(drawn(analyze(manga)), /1\|%未満/);
});

test('伏せ字にすると、著者名と書名がどこにも残らない', async () => {
  const shelves = [...SAMPLES.map((s) => s.load()), LIBRARIES.finisher, await loadFiles([new File([makeKindleZip()], 'Kindle.zip')])];
  for (const books of shelves) {
    for (const { period, stats, persona } of views(books)) {
      const masked = maskNames(stats);
      const shown = JSON.stringify(masked) + markup(buildSlides(masked, persona)) + shareText(masked, persona, true);
      // 1 文字の名前や、称号の文に普通に出てくる語は、偶然の一致と区別できないので見ない
      const fixed = JSON.stringify(persona) + markup(buildSlides(analyze([]), persona));
      const names = new Set([...stats.authors?.top.flatMap((a) => [a.name, a.work.replace(/シリーズ$/, '')]) ?? [], ...stats.stars?.picks ?? [], stats.stars?.author?.name,
        ...stats.timeline?.topDay?.titles ?? [], stats.timeline?.topDay?.series?.name, ...stats.series?.list.flatMap((s) => [s.name, s.author]) ?? []]);
      for (const name of names) if (name && name.length > 1 && !fixed.includes(name)) assert.ok(!shown.includes(name), `${period}: ${name}`);
      assert.equal(masked.total, stats.total);
      assert.deepEqual(masked.genres, stats.genres);
      if (stats.authors) assert.equal(masked.authors.top[0].name, GETA);
    }
  }
});

test('書名や著者名に入った HTML は、文字として表示する', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const books = shelf(12, (i) => ({ title: `${evil} ${i + 1}`, authors: [evil], genre: evil, star: 5 }));
  for (const { slides } of views(books)) {
    assert.doesNotMatch(markup(slides), /<img/);
    assert.match(markup(slides), /&#60;img/);
  }
});

test('紹介文は X の 1 投稿に収まる', () => {
  const weight = (text) => [...text].reduce((w, c) => w + (c.codePointAt(0) < 0x1100 ? 1 : 2), 0);
  const long = shelf(3000, () => ({ authors: ['アレクサンドラ・ヴィルヘルミナ・クリストファーソン・ジュニア'], genre: '郷土資料と自費出版とその他の棚', star: 5 }));
  assert.match(shareText(analyze(long), { title: '' }, false), /推し著者：.{23}…（3000冊）/);
  for (const books of [...SAMPLES.map((s) => s.load()), ...Object.values(LIBRARIES), long]) {
    for (const { stats, persona } of views(books)) {
      const text = shareText(stats, persona, false);
      assert.ok(weight(text) <= 280, `${weight(text)}: ${text}`);
      assert.match(text, /#KindleWrapped$/);
    }
  }
});
