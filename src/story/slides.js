// 集計結果を 1 枚ずつの HTML にする。DOM には触らない（Node からも全スライドを検査できる）。
import { html } from '../dom.js';
import { DOW, hourName, hourPart, percent } from '../core/stats.js';

const comma = (n) => n.toLocaleString('ja-JP');

/** 文中の数字だけを数字用の書体にする */
const mixed = (text) => String(text).split(/([\d.,–]+)/).map((t, i) => (i % 2 ? html`<b class="n">${t}</b>` : t));

/** 文節ごとの塊。行はこの切れ目で折り返す */
const say = (...parts) => parts.filter(Boolean).map((p) => html`<span class="nb">${typeof p === 'string' ? mixed(p) : p}</span>`);

/** 長すぎる名前を末尾「…」で詰める。長さは全角で数える */
function clip(text, max) {
  if (ems(text) <= max) return text;
  let s = text;
  while (ems(s) > max - 1) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** 0 から数え上がる大きな数字。読み上げには、途中の数ではなく最後の値を渡す */
const count = (value, digits = 0) => {
  const text = value.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return html`<b class="n" role="img" aria-label="${text}" data-count="${value.toFixed(digits)}">${text}</b>`;
};

/** 切れ目のいいところでだけ折り返せるジャンル名 */
const genreParts = (name) => name.split(/(?<=・|^ノン)/);
const genreLabel = (name) => genreParts(name).map((p) => html`${p}<wbr>`);

/** 全角を 1 と数えた字幅 */
const ems = (text) => [...text].reduce((w, c) => w + (c > '\u00ff' ? 1 : /[A-Z]/.test(c) ? 0.75 : 0.6), 0);

// 見た目を散らすための、冊数や時刻に依存しない決まった揺らぎ
const wobble = (i) => ((i * 37) % 11) / 10;

const facts = (rows) => html`<dl class="facts">${rows.filter(Boolean).map(([k, v]) => html`<div><dt>${k}</dt><dd>${mixed(v)}</dd></div>`)}</dl>`;

function opening({ total, span, perMonth, stack }) {
  const width = [...comma(total)].reduce((w, c) => w + ({ ',': 0.4, 0: 0.88, 1: 0.58 }[c] ?? 0.83), 0);
  const layers = Math.min(total, 40);
  const ratio = stack.beats && stack.beats.meters / stack.meters;
  const meters = stack.meters < 1 ? `約${Math.max(1, Math.round(stack.meters * 100))}cm` : `約${stack.meters.toFixed(1)}m`;
  const [from, to] = span ? [span.from, span.to].map(({ y, m }) => `${y}年${m}月`) : [];
  return {
    key: 'open', label: '総冊数', tone: 'accent',
    body: html`
      <div class="copy">
        <p class="say in">${say(span?.exact && (from === to ? `${from}に` : `${from}から${to}までに`), 'あなたの Kindle に集まった本は')}</p>
        <h2 class="huge in" style="--w:${width.toFixed(2)}">${count(total)}<span class="unit">冊</span></h2>
        ${facts([
          span && ['読書歴', span.text],
          perMonth >= 0.05 && ['1ヶ月に', `${perMonth.toFixed(1)}冊`],
          ['積み上げると', meters],
        ])}
      </div>
      <div class="fig pile" style="--n:${layers}" role="img" aria-label="本を積み上げた高さは${meters}">
        ${ratio && html`<p class="mark in" style="--at:${ratio.toFixed(3)}"><span>${stack.beats.name}<br>${mixed(`${stack.beats.meters}m`)}</span></p>`}
        <div class="layers">${Array.from({ length: layers }, (_, i) => html`<i class="c${(i * 7) % 5}" style="--i:${i};--w:${(0.72 + wobble(i) * 0.28).toFixed(2)};--x:${(wobble(i + 5) * 2 - 1).toFixed(2)}"></i>`)}</div>
        ${!ratio && html`<p class="low in">まだ机の上に乗る高さです</p>`}
      </div>`,
  };
}

/** 本数が多いときは、冊数はいちばん長い棒にだけ、目盛りは 1 本おきに書く。西暦の上 2 桁は、棒が細いと CSS が隠す */
const bars = (list, hot) => {
  const max = Math.max(...list.map((b) => b.n));
  const many = list.length > 8;
  const every = list.length > 12 ? 2 : 1;
  const scale = ({ short }) => (short.length === 4 ? html`<span class="century">${short.slice(0, 2)}</span>${short.slice(2)}` : short);
  return html`<div class="bars in${many && ' many'}" style="--n:${list.length}">${list.map((b, i) => html`
    <div class="bar${b === hot && ' hot'}" style="--i:${i};--v:${(b.n / max).toFixed(3)}" title="${b.label} ${b.n}冊"><span class="v">${(!many || b === hot) && b.n > 0 && b.n}</span><i></i><span class="k">${(list.length - 1 - i) % every ? '\u00a0' : scale(b)}</span></div>`)}</div>`;
};

/** 月ごとの冊数を網点の大きさで表す */
const halftone = (grid) => {
  const all = grid.flatMap((r) => r.months);
  const max = Math.max(...all);
  const peak = all.indexOf(max);
  return html`<div class="dots in" style="--rows:${grid.length + 1}" role="img" aria-label="月ごとの冊数">
    <span></span>${Array.from({ length: 12 }, (_, m) => html`<span class="k">${m + 1}</span>`)}
    ${grid.map((row, r) => html`<span class="k">${row.y}</span>${row.months.map((n, m) => html`<i title="${row.y}年${m + 1}月 ${n}冊" class="${r * 12 + m === peak && 'hot'}" style="--i:${r + m};--r:${Math.sqrt(n / max).toFixed(3)}"></i>`)}`)}
  </div>`;
};

function history({ timeline, period, total }) {
  if (!timeline) return null;
  const { unit, best, topDay, grid } = timeline;
  const scale = unit === 'year' ? '年' : '月';
  const single = best.n === 1;
  const ties = timeline.bars.filter((b) => b.n === best.n).length - 1;
  const hot = !single && timeline.bars.find((b) => b.label === best.label);
  const partly = timeline.bars.reduce((a, b) => a + b.n, 0) < total;
  const { series } = topDay ?? {};
  const haul = !topDay ? []
    : series?.n === topDay.n ? [`「${clip(series.name, 22)}」を`, `一気に${topDay.n}冊。`]
    : series?.n > 2 ? [`この日だけで${topDay.n}冊。`, `うち${series.n}冊は`, `「${clip(series.name, 22)}」です。`]
    : [`この日だけで${topDay.n}冊。`, `「${clip(topDay.titles[0], 26)}」など。`];
  return {
    key: 'history', label: '購入の年表', tone: 'paper',
    body: html`
      <div class="copy">
        <p class="say in">${single ? '本を迎える歩幅は' : unit === 'year' ? 'あなたの黄金の年は' : say(period !== 'all' && `${period}年、`, 'いちばん本を買ったのは')}</p>
        <h2 class="big in">${mixed(single ? '1冊ずつ' : best.label)}</h2>
        <p class="tell in">${single ? say(partly && '日付の分かる本は、', `どの${scale}も、多くて1冊です。`) : say(
          html`この${scale}だけで${count(best.n)}冊。`,
          ties ? `同じ冊数の${scale}が、ほかに${ties}つあります。` : best.share === 1 ? `記録のある本は、すべてこの${scale}のものです。` : `全体の${percent(best.share)}が集まっています。`,
        )}</p>
        ${topDay && html`<div class="event in">
          <p class="k">${topDay.n < 5 ? 'いちばん買った日' : '爆買い記念日'}</p>
          <p class="day">${mixed(topDay.label)}（${topDay.dow}）</p>
          <p class="tell">${say(...haul)}</p>
        </div>`}
      </div>
      <div class="fig${grid ? ' two' : ''}">${bars(timeline.bars, hot)}${grid && halftone(grid)}</div>`,
  };
}

const RAYS = { inner: 74, outer: 170 };
function clock(hours, peak) {
  const max = Math.max(...hours);
  return html`<svg class="clock" viewBox="0 0 400 400" role="img" aria-label="時間帯ごとの冊数。いちばん多いのは${peak}時台">
    <circle class="ring" cx="200" cy="200" r="${RAYS.inner - 7}"/><circle class="ring" cx="200" cy="200" r="${RAYS.outer + 5}"/>
    ${hours.map((n, h) => html`<g transform="rotate(${h * 15 + 7.5} 200 200)"><rect class="${h === peak ? 'hot' : ''}" style="--i:${h}" x="192" y="${(200 - RAYS.inner - (RAYS.outer - RAYS.inner) * (n / max)).toFixed(1)}" width="16" height="${Math.max(2, (RAYS.outer - RAYS.inner) * (n / max)).toFixed(1)}"><title>${h}時台 ${n}冊</title></rect></g>`)}
    ${[0, 6, 12, 18].map((h) => html`<text x="${200 + Math.sin((h * Math.PI) / 12) * 188}" y="${200 - Math.cos((h * Math.PI) / 12) * 188 + 6}">${h}</text>`)}
    <text class="unit" x="200" y="162">${hourPart(peak)}</text><text class="peak" x="200" y="217">${peak}</text><text class="unit" x="200" y="243">時台</text>
  </svg>`;
}

function rhythm({ rhythm: r }) {
  if (!r) return null;
  const week = r.dows && [1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: `${DOW[d]}曜日`, short: DOW[d], n: r.dows[d] }));
  const year = r.months.map((n, i) => ({ label: `${i + 1}月`, short: `${i + 1}`, n }));
  const day = r.peakDow != null && week[(r.peakDow + 6) % 7];
  const tied = r.hours?.filter((n) => n === r.hours[r.peakHour]).length > 1;
  const top = r.seasons.filter((s) => s.n === r.topSeason.n).map((s) => s.name);
  const season = top.length > 3 ? 'どれも25%ずつ'
    : r.topSeason.share === 1 ? `${top[0]}だけ`
    : `${top.join('と')}が${percent(r.topSeason.share)}${top.length > 1 ? 'ずつ' : ''}で最多`;
  return {
    key: 'rhythm', label: '買う時間', tone: 'ink',
    body: html`
      <div class="copy">
        <p class="say in">本を買うときのあなたは</p>
        <h2 class="big in" style="--fit:${ems(r.type)}">${r.type}</h2>
        <p class="tell in">${say(r.hours && `いちばん多いのは${hourName(r.peakHour)}${tied ? 'など' : ''}。`, day && `曜日は${day.label}、`, `季節は${season}です。`)}</p>
        ${r.hours && week && html`<div class="week">${bars(week, day)}</div>`}
      </div>
      <div class="fig in">${r.hours ? clock(r.hours, r.peakHour) : html`${week && bars(week, day)}${bars(year, year.reduce((a, b) => (b.n > a.n ? b : a)))}`}</div>`,
  };
}

/** 面積で割合を表す色面。半分ずつに割り続け、向きは CSS が画面の縦横で決める */
function blocks(items, depth = 0) {
  if (items.length === 1) {
    const [g] = items;
    const parts = genreParts(g.name);
    return html`<div class="block b${g.rank}" style="flex-grow:${(g.share * 100).toFixed(2)};--len:${Math.max(...parts.map(ems))};--lines:${parts.length};--all:${ems(g.name)};--chars:${[...g.name].length};--i:${g.rank}">
      <span class="name">${genreLabel(g.name)}</span><span class="rate">${mixed(percent(g.share))}</span></div>`;
  }
  const total = items.reduce((a, g) => a + g.share, 0);
  let cut = 1;
  let left = items[0].share;
  while (cut < items.length - 1 && left + items[cut].share / 2 < total / 2) left += items[cut++].share;
  return html`<div class="split d${depth % 2}" style="flex-grow:${(total * 100).toFixed(2)}">${blocks(items.slice(0, cut), depth + 1)}${blocks(items.slice(cut), depth + 1)}</div>`;
}

function genres({ genres: g, timeline, span }) {
  if (!g) return null;
  const five = g.list.slice(0, 5);
  const fifth = five.reduce((a, x) => a + x.share, 0) * 0.07; // これより小さい面には名前が入らない
  const main = five.filter((x) => x.share >= fifth).map((x, rank) => ({ ...x, rank, name: clip(x.name, 12) }));
  const rest = g.list.slice(main.length);
  const others = rest.length > 0 && `ほか${rest.length}種 ${percent(rest.reduce((a, x) => a + x.share, 0))}`;
  const [first, last] = [g.shift[0], g.shift.at(-1)];
  const story = !first ? null
    : g.shift.every((s) => s.name === first.name) ? [timeline?.unit === 'year' ? `${g.shift.length}年とも、` : 'どの時期も、', `${first.name}が主役です。`]
    : first.name === last.name ? ['寄り道をしながら、', `最後は${last.name}に戻ってきました。`]
    : [`${first.label}は${first.name}、`, `${last.label}は${last.name}。`, '興味は動きつづけています。'];
  return {
    key: 'genres', label: 'ジャンル', tone: 'alt',
    body: html`
      <div class="copy">
        <p class="say in">いちばん心をつかんだジャンルは</p>
        <h2 class="big in" style="--fit:${ems(g.list[0].name)}">${genreLabel(g.list[0].name)}</h2>
        ${story && html`<p class="tell in">${say(...story)}</p>`}
        ${g.shift.length > 0 && html`<ol class="shift" style="--rows:${Math.min(g.shift.length, 8)}">${g.shift.slice(-8).map((s, i) => html`
          <li class="in${s.name === g.list[0].name ? ' hot' : ''}" style="--i:${i}"><span class="k">${mixed(s.label)}</span><span class="name">${s.name}</span><span class="rate">${mixed(percent(s.share))}</span><i style="--v:${s.share.toFixed(3)}"></i></li>`)}</ol>`}
      </div>
      <div class="fig map" role="img" aria-label="${[...main.map((x) => `${x.name} ${percent(x.share)}`), others].filter(Boolean).join('、')}">${blocks(main)}${others && html`<p class="rest in">${mixed(others)}</p>`}</div>`,
  };
}

/** 長い名前は区切りのいいところで 2 行に分ける */
function nameLines(name) {
  if (ems(name) <= 7) return [name];
  const cuts = [...name.matchAll(/[・\s]/g)].map((m) => m.index + 1);
  if (!cuts.length) return [name];
  const half = name.length / 2;
  const at = cuts.reduce((a, b) => (Math.abs(b - half) < Math.abs(a - half) ? b : a));
  return [name.slice(0, at).trim(), name.slice(at)];
}

function authors({ authors: a }) {
  if (!a) return null;
  const max = a.top[0].n;
  const heading = max > 1 ? '推し著者' : '出会った著者'; // どの著者も 1 冊ずつなら、推しは決められない
  return {
    key: 'authors', label: heading, tone: 'paper',
    body: html`
      <div class="copy">
        <p class="say in">${max === 1 && a.unique > 1 ? say(`${comma(a.unique)}人の本を、`, '1冊ずつ迎えました。') : say(`出会った著者は${comma(a.unique)}人。`, a.unique > a.top.length && 'なかでも手が伸びたのは')}</p>
        <h2 class="mid in">${heading}${max > 1 && a.top.length > 1 && html` TOP<b class="n">${a.top.length}</b>`}</h2>
        <ol class="works">${a.top.map((x, i) => html`<li class="in" style="--i:${i}"><b class="n">${i + 1}</b><span><strong>${clip(x.name, 18)}</strong><em>${clip(x.work, 34)}</em></span></li>`)}</ol>
      </div>
      <div class="fig spines" role="img" aria-label="著者ごとの冊数">${a.top.map((x, i) => {
        const lines = nameLines(clip(x.name, 24));
        return html`<div class="spine s${i}" style="--i:${i};--v:${Math.max(0.42, x.n / max).toFixed(3)};--len:${Math.max(...lines.map(ems)).toFixed(1)};--cols:${lines.length};--digits:${String(x.n).length}" title="${x.name} ${x.n}冊">
          <span class="v">${mixed(x.n)}<small>冊</small></span><span class="name">${lines.map((l) => html`<span>${l}</span>`)}</span></div>`;
      })}</div>`,
  };
}

function stars({ stars: s, total }) {
  if (!s) return null;
  // 100 冊より多ければ 100 冊に縮めた棚、少なければ持っている本そのままの棚で見せる
  const size = Math.min(100, total);
  const lovedOf = Math.round(s.share * size);
  const lovedBooks = Math.max(1, lovedOf);
  const sway = Math.min(0.6, 1.2 * (1 - lovedBooks / size)); // ★5が多い棚では、揺らすと 2 冊が同じ場所に重なる
  const lit = new Set(Array.from({ length: lovedBooks }, (_, i) => Math.floor(((i + 0.2 + wobble(i) * sway) * size) / lovedBooks)));
  const max = Math.max(...s.dist);
  return {
    key: 'stars', label: '★5の本', tone: 'accent',
    body: html`
      <div class="copy">
        <p class="say in">最高の★5をつけた本は</p>
        <h2 class="big in">${count(s.five)}冊</h2>
        <p class="tell in">${say(lovedOf ? `${size}冊のうち${lovedOf}冊。` : '100冊に1冊もない厳しさ。', s.share <= 0.1 ? '選び抜かれた本だけの星です。' : s.share >= 0.4 ? 'いい本に出会うのがうまい人です。' : 'ここぞという本に贈られています。')}</p>
        ${facts([
          s.author && ['★5をいちばん贈った著者', `${clip(s.author.name, 16)}（${s.author.n}冊）`],
          s.genre && ['★5が多いジャンル', `${s.genre.name}（${s.genre.n}冊）`],
          s.picks.length > 0 && ['最近の★5', `「${clip(s.picks[0], 26)}」`],
        ])}
      </div>
      <div class="fig">
        <div class="shelf100 in" style="--rows:${Math.ceil(size / 20)}" role="img" aria-label="${size}冊のうち${lovedOf}冊が★5">${Array.from({ length: size }, (_, i) => html`<i class="${lit.has(i) ? 'hot' : ''}" style="--i:${i % 20};--h:${(0.76 + wobble(i) * 0.24).toFixed(2)}"></i>`)}</div>
        ${s.rated > s.five && html`<div class="dist in">${[5, 4, 3, 2, 1].map((k) => html`<span class="k">★<b class="n">${k}</b></span><i class="${k === 5 ? 'hot' : ''}" style="--v:${(s.dist[k - 1] / max).toFixed(3)}"></i><b class="n">${s.dist[k - 1]}</b>`)}</div>`}
      </div>`,
  };
}

function series({ stars: s, series: list, total }) {
  if (s || !list) return null;
  const top = list.list.slice(0, 5);
  const max = top[0].n;
  return {
    key: 'series', label: 'シリーズ', tone: 'accent',
    body: html`
      <div class="copy">
        <p class="say in">いちばん長く付き合ったシリーズは</p>
        <h2 class="mid in">${clip(top[0].name, 30)}</h2>
        <p class="tell in">${say(html`${count(top[0].n)}冊そろえました。`, `巻数ものは全部で${list.list.length}組、`, `本棚の${percent(list.books / total)}を占めています。`)}</p>
      </div>
      <ol class="fig rows">${top.map((x, r) => html`<li class="in" style="--i:${r}">
        <span class="name">${clip(x.name, 24)}</span><span class="v">${mixed(x.n)}冊</span>
        <span class="vols">${Array.from({ length: Math.min(x.n, 40) }, (_, i) => html`<i class="${r ? '' : 'hot'}" style="--h:${(0.8 + wobble(i) * 0.2).toFixed(2)};--n:${Math.min(max, 40)}"></i>`)}</span></li>`)}</ol>`,
  };
}

const title = (stats, p) => ({
  key: 'title', label: '称号', tone: 'wall',
  body: html`
    <div class="copy">
      <p class="say in">この読書史に題名をつけるなら</p>
      <h2 class="mid in">${p.name.map((l) => html`<span class="nb">${l}</span>`)}</h2>
      <p class="lead in">${p.lead}</p>
      <p class="tell in">${p.body}</p>
      ${facts(p.facts)}
    </div>
    <div class="fig"><canvas class="cover" role="img" aria-label="「${p.title}」という題名の本の表紙"></canvas></div>`,
});

const share = () => ({ key: 'share', label: '読書史カード', tone: 'wall', body: null });

/** @returns {{key: string, label: string, tone: string, body: ReturnType<typeof html> | null}[]} */
export const buildSlides = (stats, persona) =>
  [opening, history, rhythm, genres, authors, stars, series, title, share].map((make) => make(stats, persona)).filter(Boolean);
