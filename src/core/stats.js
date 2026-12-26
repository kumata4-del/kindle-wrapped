// 蔵書と期間から、スライドと画像に出す数字をまとめて作る。出せない項目は null にし、画面側はそれを見て飛ばす。
import { NO_TITLE, seriesOf, shortTitle } from './titles.js';

const MM_PER_BOOK = 15; // ページ数が分からない本。文庫と単行本の中間
const MM_PER_PAGE = 0.05; // 紙 1 枚 0.1mm
const FEW = 5; // これより少ない冊数からは癖を語らない

export const DOW = ['日', '月', '火', '水', '木', '金', '土'];

/** 「深夜1時台」のような呼び方 */
export const hourPart = (h) => (h < 4 ? '深夜' : h < 6 ? '早朝' : h < 11 ? '朝' : h < 14 ? '昼' : h < 17 ? '' : h < 19 ? '夕方' : '夜');
export const hourName = (h) => `${hourPart(h)}${h}時台`;

/** 割合の書き方。ほかにもあるのに 0% や 100% とは書かない */
export const percent = (v) => (v > 0 && v < 0.005 ? '1%未満' : `${v < 1 ? Math.min(99, Math.round(v * 100)) : 100}%`);

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const zeros = (n) => Array(n).fill(0);
const topIndex = (xs) => xs.indexOf(Math.max(...xs));
const dowOf = (b) => new Date(Date.UTC(b.y, b.m - 1, b.d)).getUTCDay();
const monthNo = (b) => b.y * 12 + b.m - 1;

/** 多い順。同数なら先に出てきた順 */
function tally(names) {
  const map = new Map();
  for (const name of names) if (name) map.set(name, (map.get(name) ?? 0) + 1);
  return [...map].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
}

/** 1 位。同数で並んでいれば null */
function leader(names) {
  const [a, b] = tally(names);
  return a && a.n > (b?.n ?? 0) ? a : null;
}

/** 書名を見せる本の候補。書名の分からない本は、それしか無いときだけ残す */
function named(books) {
  const known = books.filter((b) => b.title !== NO_TITLE);
  return known.length ? known : books;
}

/** 同じ書名で 2 巻以上そろっているものをシリーズとみなす */
function seriesIn(books) {
  const groups = new Map();
  for (const b of books) {
    const s = seriesOf(b.title);
    if (!s) continue;
    const g = groups.get(s.name) ?? { name: s.name, author: b.authors[0] ?? '', vols: new Set() };
    g.vols.add(s.vol);
    groups.set(s.name, g);
  }
  return [...groups.values()]
    .filter((g) => g.vols.size > 1)
    .map((g) => {
      const [no, ...others] = new Set([...g.vols].map(Math.floor));
      // 上下巻しか無ければ、「館47（上）」の 47 は巻数ではなく名前の一部
      const name = others.length ? g.name : `${g.name}${/\w$/.test(g.name) ? ' ' : ''}${no}`;
      return { name, author: g.author, n: g.vols.size };
    })
    .sort((a, b) => b.n - a.n);
}

/** 日付のある本が 1 冊でもある年。古い順 */
export const yearsOf = (books) => [...new Set(books.map((b) => b.y).filter(Boolean))].sort((a, b) => a - b);

/** 読書歴。年別のときは、記録の最初と最後の月で切った範囲を 1 年分とみなす */
function spanOf(all, period) {
  const dated = all.filter((b) => b.y);
  if (!dated.length) return null;
  const years = yearsOf(dated);
  const starts = dated.map((b) => b.y * 12 + (b.m || 1) - 1);
  const ends = dated.map((b) => b.y * 12 + (b.m || 12) - 1);
  let from = Math.min(...starts);
  let to = Math.max(...ends);
  if (period !== 'all') {
    from = Math.max(from, period * 12);
    to = Math.min(to, period * 12 + 11);
  }
  const months = to - from + 1;
  const told = period === 'all' ? all : dated;
  const text = [months >= 12 && `${Math.floor(months / 12)}年`, months % 12 && `${months % 12}ヶ月`].filter(Boolean).join('');
  return {
    from: { y: Math.floor(from / 12), m: (from % 12) + 1 },
    to: { y: Math.floor(to / 12), m: (to % 12) + 1 },
    // 「何年何月から何年何月までに」と言えるか。月の分からない本が少しだけなら言ってよい
    exact: told.filter((b) => b.m).length >= told.length * 0.95,
    months,
    text,
    // 冊数と並べて書く期間。日付の分かる本が半分に満たなければ、全体の期間とは言えないので空にする
    label: dated.length * 2 < told.length ? '' : period !== 'all' ? `${period}年` : years.length > 1 ? `${years[0]}–${years.at(-1)}年` : `${years[0]}年`,
  };
}

function timelineOf(books, period, span) {
  const dated = books.filter((b) => b.y);
  if (!dated.length) return null;
  const withMonth = dated.filter((b) => b.m);
  const years = yearsOf(dated);
  const byYear = period === 'all' && years.length > 1;
  if (!byYear && !withMonth.length) return null;

  const grid = [];
  for (let y = years[0]; y <= years.at(-1); y++) {
    const months = zeros(12);
    for (const b of withMonth) if (b.y === y) months[b.m - 1]++;
    grid.push({ y, n: dated.filter((b) => b.y === y).length, months });
  }
  const bars = byYear
    ? grid.map(({ y, n }) => ({ label: `${y}年`, short: `${y}`, n }))
    : grid[0].months.map((n, i) => ({ label: `${i + 1}月`, short: `${i + 1}`, n }));
  const best = bars[topIndex(bars.map((b) => b.n))];

  // 最初の月から最後の月まで。買わなかった月は 0
  const monthly = [];
  if (withMonth.length) {
    const from = span.from.y * 12 + span.from.m - 1;
    monthly.push(...zeros(span.months));
    for (const b of withMonth) monthly[monthNo(b) - from]++;
  }
  const mean = sum(monthly) / monthly.length;

  const days = new Map();
  for (const b of withMonth) {
    if (!b.d) continue;
    const key = b.y * 10000 + b.m * 100 + b.d;
    days.set(key, [...(days.get(key) ?? []), b]);
  }
  const [top] = [...days.values()].sort((a, b) => b.length - a.length);
  const spree = sum([...days.values()].filter((d) => d.length >= FEW).map((d) => d.length));

  return {
    unit: byYear ? 'year' : 'month',
    bars,
    grid: byYear && withMonth.length ? grid : null,
    best: { ...best, share: best.n / books.length },
    monthly,
    unevenness: monthly.length ? Math.sqrt(sum(monthly.map((n) => (n - mean) ** 2)) / monthly.length) / mean : null,
    spreeShare: days.size ? spree / withMonth.length : 0,
    topDay: top?.length > 1
      ? {
          label: `${top[0].y}年${top[0].m}月${top[0].d}日`,
          dow: DOW[dowOf(top[0])],
          n: top.length,
          titles: named(top).map((b) => shortTitle(b.title)),
          series: seriesIn(top)[0] ?? null,
        }
      : null,
  };
}

const SEASONS = ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'];
const SEASON_TYPE = { 春: '新生活スタート派', 夏: '夏休み読書派', 秋: '秋の夜長派', 冬: '冬ごもり派' };
// [称号, 当てはまる時間帯か, 偏りが無いときの割合]
const RHYTHMS = {
  night: ['深夜のポチり魔', (h) => h >= 22 || h < 4, 6 / 24],
  morning: ['夜明けの一番客', (h) => h >= 4 && h < 7, 3 / 24],
  commute: ['通勤タイム派', (h, dow) => dow % 6 !== 0 && ((h >= 7 && h < 10) || (h >= 17 && h < 20)), (5 / 7) * (6 / 24)],
  forenoon: ['午前中のひと息派', (h) => h >= 9 && h < 11, 2 / 24],
  lunch: ['昼休みハンター', (h) => h >= 11 && h < 14, 3 / 24],
  afternoon: ['昼下がりのんびり派', (h) => h >= 14 && h < 17, 3 / 24],
  evening: ['夕食後のお楽しみ派', (h) => h >= 19 && h < 22, 3 / 24],
  weekend: ['週末まとめ買い派', (h, dow) => dow % 6 === 0, 2 / 7],
};

/** 総冊数の隣に書ける、よく買う時間。1 つに決まらないときと、夜の称号なのに昼が 1 位のようなときは '' */
export const hourBeside = ({ band }, { hourClear, peakHour }) => (hourClear && (!band || RHYTHMS[band][1](peakHour, 1)) ? hourName(peakHour) : '');

function rhythmOf(books) {
  const months = books.filter((b) => b.m);
  const days = months.filter((b) => b.d);
  const timed = days.filter((b) => b.h >= 0);
  if (months.length < FEW) return null;

  const count = (list, size, key) => {
    if (list.length < FEW) return null;
    const out = zeros(size);
    for (const b of list) out[key(b)]++;
    return out;
  };
  const hours = count(timed, 24, (b) => b.h);
  const dows = count(days, 7, dowOf);
  const seasons = ['春', '夏', '秋', '冬'].map((name) => ({ name, n: months.filter((b) => SEASONS[b.m - 1] === name).length }));
  const topSeason = seasons[topIndex(seasons.map((s) => s.n))];

  const share = {};
  let type = null;
  let strongest = 0.12;
  for (const [key, [name, test, base]] of Object.entries(RHYTHMS)) {
    const pool = key === 'weekend' ? days : timed;
    if (pool.length < FEW) continue;
    share[key] = pool.filter((b) => test(b.h, dowOf(b))).length / pool.length;
    // 帯の広さが違うものどうしを、ばらつきで割って比べる
    const lean = (share[key] - base) / Math.sqrt(base * (1 - base));
    if (lean > strongest) [type, strongest] = [name, lean];
  }
  // 均等なときの 1.3 倍を超え、並ぶものも無いときだけ、「よく買う時間」「よく買う曜日」「よく買う季節」と言う
  const isEven = (counts) => Math.max(...counts) <= (sum(counts) / counts.length) * 1.3;
  const leads = (counts) => !isEven(counts) && counts.filter((n) => n === Math.max(...counts)).length === 1;
  const peakDow = dows && leads(dows) ? topIndex(dows) : null;
  const bySeason = seasons.map((s) => s.n);
  const clear = leads(bySeason);
  const plain = hours ? '24時間いつでも派'
    : peakDow != null ? `${DOW[peakDow]}曜日の常連`
    : dows && isEven(dows) ? '曜日を選ばない派'
    : clear ? SEASON_TYPE[topSeason.name]
    : isEven(bySeason) ? '季節を選ばない派' : '気の向くまま派';
  return {
    hours,
    peakHour: hours && topIndex(hours),
    hourClear: Boolean(hours && leads(hours)),
    dows,
    peakDow,
    months: count(months, 12, (b) => b.m - 1),
    seasons,
    topSeason: { ...topSeason, share: topSeason.n / months.length, clear },
    share,
    type: type ?? plain,
  };
}

function genresOf(books, timeline) {
  const known = books.filter((b) => b.genre);
  if (!known.length) return null;
  const list = tally(known.map((b) => b.genre)).map((g) => ({ ...g, share: g.n / known.length }));

  const steps = timeline?.unit === 'year'
    ? yearsOf(known).map((y) => [`${y}年`, known.filter((b) => b.y === y)])
    : [0, 3, 6, 9].map((q) => [`${q + 1}–${q + 3}月`, known.filter((b) => b.m > q && b.m <= q + 3)]);
  const shift = steps
    .filter(([, group]) => group.length >= 3)
    .map(([label, group]) => {
      const mix = tally(group.map((b) => b.genre)).map((g) => ({ ...g, share: g.n / group.length }));
      return { label, name: mix[0].name, share: mix[0].share, mix };
    });
  return {
    known: known.length,
    list,
    // 総冊数の隣に書ける、1 位のジャンルの割合。ジャンルの分かる本が半分に満たなければ、全体のこととは言えないので null
    topShare: known.length * 2 < books.length ? null : list[0].share,
    // 1 冊ずつ均等に散らばっていたら何ジャンル分か（多様さの実効数）
    variety: Math.exp(-sum(list.map((g) => g.share * Math.log(g.share)))),
    shift: shift.length > 1 ? shift : [],
  };
}

function authorsOf(books) {
  const known = books.filter((b) => b.authors.length);
  if (!known.length) return null;
  const ranking = tally(known.map((b) => b.authors[0]));
  const top = ranking.slice(0, 5).map(({ name, n }) => {
    const own = named(known.filter((b) => b.authors[0] === name));
    const [series] = seriesIn(own);
    const loved = own.find((b) => b.star === 5);
    const work = series && series.n >= n * 0.4 ? (/シリーズ\d*$/.test(series.name) ? series.name : `${series.name}シリーズ`) : shortTitle((loved ?? own[0]).title);
    return { name, n, share: n / known.length, work, genre: tally(own.map((b) => b.genre))[0]?.name ?? '' };
  });
  return { known: known.length, unique: ranking.length, top };
}

function starsOf(books) {
  const dist = [1, 2, 3, 4, 5].map((s) => books.filter((b) => b.star === s).length);
  const loved = books.filter((b) => b.star === 5);
  if (!loved.length) return null;
  return {
    dist,
    rated: sum(dist),
    five: loved.length,
    share: loved.length / books.length,
    author: leader(loved.map((b) => b.authors[0])),
    genre: leader(loved.map((b) => b.genre)),
    // 「最近の」と書くので、日付の分かる本だけ
    picks: named(loved.filter((b) => b.y)).slice(-3).reverse().map((b) => shortTitle(b.title)),
  };
}

const HEIGHTS = [
  [0.3, '30cmの定規'], [0.7, '学校の机'], [1.7, '大人の背丈'], [2.4, '部屋の天井'], [3.05, 'バスケットのゴール'], [5, 'キリン'],
  [11.3, '鎌倉の大仏'], [15, '奈良の大仏'], [31.5, '姫路城の天守'], [46, '自由の女神'], [56, 'ピサの斜塔'], [108, '通天閣'], [333, '東京タワー'],
].map(([meters, name]) => ({ meters, name }));

/**
 * @param {import('./load.js').Book[]} all
 * @param {'all' | number} period
 */
export function analyze(all, period = 'all') {
  const books = period === 'all' ? all : all.filter((b) => b.y === period);
  const span = spanOf(all, period);
  const timeline = timelineOf(books, period, span);
  const meters = sum(books.map((b) => (b.pages ? b.pages * MM_PER_PAGE : MM_PER_BOOK))) / 1000;
  const series = seriesIn(books);
  const read = books.filter((b) => b.read).length;
  return {
    period,
    total: books.length,
    span,
    perMonth: span && books.filter((b) => b.y).length / span.months,
    // 積んだ高さより低いもののうち、いちばん高いものと比べる
    stack: { meters, beats: HEIGHTS.findLast((h) => h.meters <= meters) ?? null },
    timeline,
    rhythm: rhythmOf(books),
    genres: genresOf(books, timeline),
    authors: authorsOf(books),
    stars: starsOf(books),
    series: series.length ? { list: series, books: sum(series.map((s) => s.n)) } : null,
    read: read ? { n: read, share: read / books.length } : null,
  };
}
