// 本の表紙と、シェア用のまとめ画像を Canvas に描く。寸法はすべて描く枠に対する割合で決める。
import { hourName, percent } from './core/stats.js';
import { mix } from './themes.js';

export const FONT = {
  serif: '800 1px "Kaisei Tokumin", serif',
  num: '400 1px "Gravitas One", "Kaisei Tokumin", serif',
  sans: '700 1px "Zen Kaku Gothic New", sans-serif',
};
export const FORMATS = { tall: { w: 1080, h: 1920, name: '9x16' }, wide: { w: 1200, h: 675, name: '16x9' } };

const setFont = (ctx, font, size) => { ctx.font = FONT[font].replace('1px', `${size}px`); };

/** 枠の幅に収まるまで縮め、それでも余れば末尾を「…」にする。edge は図柄に重なる文字を読ませる縁取りの色。描いた幅を返す */
function text(ctx, value, x, y, { font = 'sans', size, color, max = Infinity, align = 'left', min = 0.66, edge }) {
  let s = String(value);
  setFont(ctx, font, size);
  const natural = ctx.measureText(s).width;
  if (natural > max) setFont(ctx, font, size * Math.max(min, max / natural));
  if (ctx.measureText(s).width > max + 0.5) {
    while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
    s = `${s.trimEnd()}…`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (edge) {
    Object.assign(ctx, { strokeStyle: edge, lineWidth: size * 0.3, lineJoin: 'round' });
    ctx.strokeText(s, x, y);
  }
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}

/** [書体, 文字, 大きさの比]。数字だけ書体を替える */
const partsOf = (value) => String(value).split(/([\d.,–]+)/).filter(Boolean).map((t) => (/^[\d.,–]+$/.test(t) ? ['num', t, 1] : ['serif', t, 0.72]));
const widthOf = (ctx, parts, size) => parts.reduce((w, [font, t, r]) => (setFont(ctx, font, size * r), w + ctx.measureText(t).width), 0);

/** 数字まじりの 1 行。max に収まるまで縮め、描いた幅を返す */
function mixed(ctx, value, x, y, { size, color, max = Infinity, align = 'left' }) {
  const parts = partsOf(value);
  const fit = size * Math.min(1, max / widthOf(ctx, parts, size));
  const total = widthOf(ctx, parts, fit);
  let at = align === 'right' ? x - total : x;
  for (const [font, t, r] of parts) at += text(ctx, t, at, y, { font, size: r * fit, color });
  return total;
}

const TURN = /[ー〜～―…（）「」]/;
const SMALL = /[っゃゅょぁぃぅぇぉッャュョァィゥェォ、。]/;
/** 縦書き 1 行。x は行の中心、y は 1 字目の上端。draw は 1 字の描き方 */
function vertical(ctx, value, x, y, size, draw) {
  setFont(ctx, 'serif', size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [...value].forEach((c, i) => {
    ctx.save();
    ctx.translate(x, y + size * (i + 0.5));
    // 長音は横組みの字形を寝かせ、縦組みの向きに裏返す
    if (TURN.test(c)) { ctx.rotate(Math.PI / 2); if (c === 'ー') ctx.scale(1, -1); }
    const shift = SMALL.test(c) ? size * 0.12 : 0;
    draw(c, shift, -shift);
    ctx.restore();
  });
}

/** 読書の時間帯（無ければ月、曜日、ジャンル）を放射状の図柄にする */
export function raysOf({ rhythm, genres }) {
  const values = rhythm?.hours ?? rhythm?.months ?? genres?.list.map((g) => g.n) ?? [];
  const list = values.length >= 5 ? values : [5, 8, 6, 9, 7, 5, 8, 6, 9, 7, 6, 8];
  const max = Math.max(...list);
  return list.map((n) => n / max);
}

function rosette(ctx, cx, cy, inner, outer, rays, tone) {
  const step = (Math.PI * 2) / rays.length;
  rays.forEach((v, i) => {
    const mid = step * (i + 0.5) - Math.PI / 2;
    const [a, b] = [mid - step * 0.36, mid + step * 0.36];
    const r = inner + (outer - inner) * Math.max(0.04, v);
    ctx.fillStyle = v === 1 ? tone.hot : mix(tone.fg, tone.bg, 0.3);
    ctx.beginPath();
    ctx.arc(cx, cy, r, a, b);
    ctx.arc(cx, cy, inner, b, a, true);
    ctx.fill();
  });
  ctx.fillStyle = tone.hot;
  ctx.beginPath();
  ctx.arc(cx, cy, inner * 0.82, 0, Math.PI * 2);
  ctx.fill();
}

/** 下から上へ薄れていく網点 */
function halftone(ctx, { x, y, w, h }, pitch, color) {
  ctx.fillStyle = color;
  for (let row = 0; row * pitch < h; row++) {
    const r = pitch * 0.52 * (1 - (row * pitch) / h);
    for (let cx = x + (row % 2 ? pitch / 2 : 0); cx < x + w + pitch; cx += pitch) {
      ctx.beginPath();
      ctx.arc(cx, y + h - row * pitch, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** 題名を縦書きで置いた表紙の絵。題名は右の行から左へ、2 行目から少し下げる。reach は題名が使ってよい高さの割合 */
function art(ctx, box, { name, rays, tone, reach = 0.86 }) {
  const { x, y, w, h } = box;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = tone.bg;
  ctx.fillRect(x, y, w, h);
  const unit = Math.min(w, h * 0.78);
  halftone(ctx, { x, y: y + h * 0.45, w, h: h * 0.55 }, unit / 34, mix(tone.fg, tone.bg, 0.13));
  const longest = Math.max(...name.map((l, i) => l.length + i * 0.6));
  const size = Math.min(w / (name.length * 1.12 + 1.5), (h * reach) / longest);
  // 図柄の中心は、題名の左に空いたところの真ん中
  const free = w - size * (name.length * 1.14 + 0.5);
  rosette(ctx, x + Math.max(free / 2, unit * 0.16), y + h * 0.6, unit * 0.13, unit * 0.64, rays, tone);
  const write = (draw) => name.forEach((line, i) => vertical(ctx, line, x + w - size * (1.05 + i * 1.14), y + h * 0.07 + size * i * 0.6, size, draw));
  // 図柄に重なっても読めるよう、先に地の色で縁を取る
  Object.assign(ctx, { strokeStyle: tone.bg, fillStyle: tone.fg, lineWidth: size * 0.16, lineJoin: 'round' });
  write((c, dx, dy) => ctx.strokeText(c, dx, dy));
  write((c, dx, dy) => ctx.fillText(c, dx, dy));
  ctx.restore();
}

/**
 * 帯付きの表紙。入口のサンプルと称号のスライドで使う
 * @param {{name: string[], rays: number[], tone: object, band: [string, string?]}} book
 */
export function drawCover(ctx, w, h, book) {
  const { tone, band } = book;
  const top = h * 0.79;
  art(ctx, { x: 0, y: 0, w, h: top }, book);
  ctx.fillStyle = tone.hot;
  ctx.fillRect(0, top, w, h - top);
  const pad = w * 0.075;
  const two = band.length > 1;
  mixed(ctx, band[0], pad, top + (h - top) * (two ? 0.6 : 0.68), { size: h * 0.105, color: tone.onHot, max: w - pad * 2 });
  if (two) text(ctx, band[1], pad, top + (h - top) * 0.86, { size: h * 0.034, color: tone.onHot, max: w - pad * 2 });
}

function ranking(ctx, { x, y, w, h }, title, rows, tone, u) {
  text(ctx, title, x, y + 26 * u, { size: 26 * u, color: tone.sub, max: w });
  const gap = Math.min((h - 44 * u) / 5, 76 * u);
  rows.slice(0, 5).forEach((row, i) => {
    const base = y + 44 * u + gap * (i + 0.74);
    const size = (i ? 36 : 44) * u;
    const right = mixed(ctx, row.value, x + w, base, { size: size * 0.95, color: tone.fg, align: 'right' });
    mixed(ctx, i + 1, x, base, { size: size * 0.8, color: tone.sub });
    text(ctx, row.name, x + 42 * u, base, { font: 'serif', size, color: tone.fg, max: w - right - 58 * u });
    ctx.fillStyle = i ? mix(tone.fg, tone.bg, 0.42) : tone.hot;
    ctx.fillRect(x, base + gap * 0.17, w * row.ratio, 5 * u);
  });
}

/** 見出しと数字の組を、間隔をそろえて横に並べる */
function cells(ctx, x, y, w, list, tone, u) {
  const widths = list.map(([label, value]) => (setFont(ctx, 'sans', 24 * u), Math.max(ctx.measureText(label).width, widthOf(ctx, partsOf(value), 50 * u))));
  const gap = Math.min(80 * u, (w - widths.reduce((a, b) => a + b, 0)) / Math.max(1, list.length - 1));
  list.forEach(([label, value], i) => {
    text(ctx, label, x, y + 24 * u, { size: 24 * u, color: tone.sub });
    mixed(ctx, value, x, y + 78 * u, { size: 50 * u, color: tone.fg });
    x += widths[i] + gap;
  });
}

/** 数字の面。u は縦型を 1 とした文字の倍率 */
function facts(ctx, box, { stats, persona, tone, u }) {
  const { total, span, perMonth, stack, timeline, rhythm, genres, authors, stars, series } = stats;
  const { x, y, w, h } = box;
  ctx.fillStyle = tone.bg;
  ctx.fillRect(x, y, w, h);
  const pad = 60 * u;
  const [left, wide] = [x + pad, w - pad * 2];

  const used = mixed(ctx, `${total.toLocaleString('ja-JP')}冊`, left, y + 208 * u, { size: 196 * u, color: tone.fg, max: wide * 0.66 });
  const side = left + used + 36 * u;
  const meters = stack.meters < 1 ? `約${Math.max(1, Math.round(stack.meters * 100))}cm` : `約${stack.meters.toFixed(1)}m`;
  [span && [span.label, 30], perMonth >= 0.05 && [`月に${perMonth.toFixed(1)}冊`, 34], [`積むと${meters}`, 34]].filter(Boolean)
    .forEach(([line, size], i) => mixed(ctx, line, side, y + (106 + i * 51) * u, { size: size * u * 1.15, color: tone.fg, max: left + wide - side }));

  const boards = [
    authors && [authors.top[0].n > 1 ? '推し著者' : '出会った著者', authors.top.map((a) => ({ name: a.name, value: `${a.n}冊`, ratio: a.n / authors.top[0].n }))],
    genres && ['推しジャンル', genres.list.map((g) => ({ name: g.name, value: percent(g.share), ratio: g.n / genres.list[0].n }))],
    series && ['長く付き合ったシリーズ', series.list.map((s) => ({ name: s.name, value: `${s.n}冊`, ratio: s.n / series.list[0].n }))],
  ].filter(Boolean).slice(0, 2);
  const figures = [
    timeline?.best.n > 1 && [`いちばん買った${timeline.unit === 'year' ? '年' : '月'}`, timeline.best.label],
    timeline?.topDay && ['1日の最多', `${timeline.topDay.n}冊`],
    rhythm && (rhythm.hours ? ['買う時間', hourName(rhythm.peakHour)] : rhythm.topSeason.clear && ['よく買う季節', rhythm.topSeason.name]),
    stars && ['★5をつけた本', `${stars.five}冊`],
  ].filter(Boolean);

  const foot = (figures.length ? 192 : 60) * u; // 下段の数字とハッシュタグの高さ
  const top = y + 258 * u;
  const col = (wide - 48 * u) / 2;
  boards.forEach(([title, rows], i) => ranking(ctx, { x: left + i * (col + 48 * u), y: top, w: boards.length > 1 ? col : wide, h: h - 258 * u - foot - 30 * u }, title, rows, tone, u));
  // 書名しか無いデータでは並べるものが無いので、称号の一言を置く
  if (!boards.length) text(ctx, persona.lead, left, top + 60 * u, { font: 'serif', size: 52 * u, color: tone.fg, max: wide });
  cells(ctx, left, y + h - foot, wide, figures, tone, u);
  text(ctx, '#KindleWrapped', x + w - pad, y + h - 22 * u, { size: 24 * u, color: tone.sub, align: 'right' });
}

/**
 * まとめ画像。縦は表紙の下に帯、横は表紙の右に帯を置く
 * @param {'tall' | 'wide'} format
 * @param {{stats: object, persona: object, theme: object}} view
 */
export function drawPoster(ctx, format, { stats, persona, theme }) {
  const { w, h } = FORMATS[format];
  const cover = { name: persona.name, rays: raysOf(stats), tone: theme.ink };
  if (format === 'tall') {
    art(ctx, { x: 0, y: 0, w, h: 1090 }, { ...cover, reach: 0.79 });
    text(ctx, 'わたしの読書史に題名をつけるなら', 60, 96, { size: 30, color: theme.ink.sub });
    text(ctx, persona.lead, 60, 1048, { font: 'serif', size: 40, color: theme.ink.fg, max: w - 120, edge: theme.ink.bg });
    facts(ctx, { x: 0, y: 1090, w, h: h - 1090 }, { stats, persona, tone: theme.paper, u: 1 });
  } else {
    art(ctx, { x: 0, y: 0, w: 440, h }, cover);
    facts(ctx, { x: 440, y: 0, w: w - 440, h }, { stats, persona, tone: theme.paper, u: 0.74 });
  }
}

/** 画像に出る文字のフォントを先に読み込む。Canvas は読み込みを待ってくれない。読めない書体があっても、端末の書体で続ける */
export const loadFonts = (...values) => {
  const chars = [...new Set(JSON.stringify(values) + '0123456789.,–%冊年月日時台約積むとに★…〓推し出会った著者ジャンル長く付き合ったシリーズいちばんよく買う時間季節未満春夏秋冬深夜早朝昼夕方1日の最多5をつけた本わたしの読書史に題名をつけるならKindleWrapped#cm')].join('');
  return Promise.allSettled(Object.values(FONT).map((font) => document.fonts.load(font, chars)));
};
