// 読書史カードと表紙を Canvas に描く。1 冊の本のカバーを平らに広げた形で、表紙と、背と、下に巻いた帯がある。
// 表紙の絵は本棚。背の高さは月ごとの冊数、帯と同じ色の背の割合は、いちばん多いジャンルの割合
import { GETA } from './core/mask.js';
import { hourBeside, percent } from './core/stats.js';

const FONT = {
  serif: '800 1px "Kaisei Tokumin", serif',
  num: '400 1px "Gravitas One", "Kaisei Tokumin", serif',
  sans: '700 1px "Zen Kaku Gothic New", sans-serif',
};
// shelf は棚板の上端、spine は背の左上、unit は「冊」の、lead は称号の一言の大きさ
export const FORMATS = {
  // 縦の上の余白は、ストーリーの画面で名前や閉じるボタンが重なる分
  tall: { w: 1080, h: 1920, name: '9x16', pad: 56, top: 160, shelf: 1060, board: 14, rows: 3, spine: [612, 1074], unit: 180, lead: 50 },
  wide: { w: 1200, h: 675, name: '16x9', pad: 40, top: 40, shelf: 524, board: 10, rows: 2, spine: [880, 0], unit: 150, lead: 30 },
};

const setFont = (ctx, font, size) => { ctx.font = FONT[font].replace('1px', `${size}px`); };
const box = (ctx, color, ...rect) => { ctx.fillStyle = color; ctx.fillRect(...rect); };
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });
/** 同じ番号には同じ値を返す乱数。同じデータからは、いつも同じ絵になる */
const rnd = (i, salt) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

const LATIN = /\p{Script=Latin}/u;
/** [書体, 文字, 大きさの比]。数字と英字は書体を替える。明朝の英字は、かなの隣では細く見える */
const partsOf = (value) => value.split(/([\d.,–%]+|\p{Script=Latin}+|〓+)/u).filter(Boolean)
  .map((t) => (/[\d.,–%]/.test(t) ? ['num', t, 1] : LATIN.test(t) ? ['num', t, 0.8] : ['serif', t, 0.86]));
const widthOf = (ctx, value, size) => partsOf(value).reduce((w, [font, t, r]) => (setFont(ctx, font, size * r), w + ctx.measureText(t).width), 0);

/** max に収まる大きさ。何行かを渡すと、全部が収まる 1 つの大きさにする */
const fitted = (ctx, size, max, ...lines) => size * Math.min(1, ...lines.map((line) => max / widthOf(ctx, line, size)));

/** 数字まじりの 1 行。max に収まるまで縮める。行頭は字面でそろえる */
function mixed(ctx, value, x, y, { size, color, max = Infinity }) {
  const fit = fitted(ctx, size, max, value);
  Object.assign(ctx, { fillStyle: color, textAlign: 'left', textBaseline: 'alphabetic' });
  partsOf(value).forEach(([font, t, r], i) => {
    setFont(ctx, font, fit * r);
    const { width, actualBoundingBoxLeft } = ctx.measureText(t);
    if (!i && t[0] !== '〓') x += actualBoundingBoxLeft;
    // 〓 はこの書体だと等号の並びに見えるので、塗りつぶした長方形で伏せる
    if (t[0] === '〓') ctx.fillRect(x, y - fit * 0.7, width, fit * 0.8);
    else ctx.fillText(t, x, y);
    x += width;
  });
}

/** 幅に収めると least より小さくなる行を、真ん中に近い切れ目で 2 行に割る */
function wrap(ctx, value, max, least) {
  if (widthOf(ctx, value, least) <= max) return [value];
  const chars = [...value];
  const mid = chars.length / 2;
  const cuts = chars.flatMap((c, i) => (/[・＝=、 ]/.test(c) ? i + 1 : [])).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  const at = cuts[0] ?? Math.ceil(mid);
  return [chars.slice(0, at).join(''), chars.slice(at).join('')];
}

const TURN = /[ー〜～―—–‐−…゠＝=（）()［］[\]｛｝{}「」『』【】〈〉《》〔〕-]/;
const SMALL = /[っゃゅょゎぁぃぅぇぉッャュョヮァィゥェォヵヶ]/;
const WORD = /\p{L}\p{Ll}|\p{Lu}{6}/u;
/**
 * 縦書きの 1 行を [文字, 何字ぶんの長さか] に割る。続く数字は 1 字の幅に詰める。
 * 英語の名前は、本物の背表紙と同じように、ひと続きのまま寝かせる。SF や J.K. のような頭文字は立てておく
 */
const cells = (ctx, value) => (value.match(/\p{Script=Latin}[\p{Script=Latin}\d .'’&-]*|\d+|./gu) ?? [])
  .flatMap((t) => (LATIN.test(t) && WORD.test(t) ? [[t, widthOf(ctx, t, 100) / 100]] : t.replaceAll('.', '・').match(/\d+|./gu).map((c) => [c, 1])));
/** 縦書き 1 行。x は行の中心、y は 1 字目の上端 */
function vertical(ctx, value, x, y, size, color) {
  for (const [c, long] of cells(ctx, value)) {
    ctx.save();
    ctx.translate(x, y);
    y += size * long;
    if (long !== 1) {
      ctx.rotate(Math.PI / 2);
      mixed(ctx, c, 0, size * 0.28, { size, color });
    } else {
      Object.assign(ctx, { fillStyle: color, textAlign: 'center', textBaseline: 'middle' });
      if (/\d/.test(c) || LATIN.test(c)) setFont(ctx, 'num', size * 0.8); else setFont(ctx, 'serif', size);
      ctx.translate(0, size / 2);
      // 長音は横組みの字形を寝かせ、縦組みの向きに裏返す
      if (TURN.test(c)) { ctx.rotate(Math.PI / 2); if (c === 'ー') ctx.scale(1, -1); }
      // 句読点と小さい字は、横組みでは左下に寄っている
      const shift = /[、。]/.test(c) ? size * 0.62 : SMALL.test(c) ? size * 0.12 : 0;
      ctx.fillText(c, shift, -shift, size * 1.1);
    }
    ctx.restore();
  }
}

/** 題名を縦書きで、right を右端にして w × h に収める。右の行から左へ */
function titled(ctx, name, right, y, w, h, color) {
  const gap = w * 0.05;
  const sizes = name.map((line) => Math.min((w - gap * (name.length - 1)) / name.length, h / line.length));
  for (let i = sizes.length - 2; i >= 0; i--) sizes[i] = Math.min(sizes[i], sizes[i + 1]); // かかる言葉を、決め言葉より大きくしない
  let x = right + sizes[0] * 0.03; // 字の右にある余白の分
  name.forEach((line, i) => { vertical(ctx, line, x - sizes[i] / 2, y, sizes[i], color); x -= sizes[i] + gap; });
}

/** 背表紙 1 冊を、左上を原点にして描く。labels のうち刷れたものを返す。inside は、その点が絵の内側かどうか */
function book(ctx, w, h, i, color, ink, labels, inside) {
  const line = { [ink.third]: ink.onThird, [ink.hot]: ink.onHot }[color] ?? ink.bg;
  const m = ctx.getTransform();
  const seen = (x, y) => inside(m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
  const shown = (x) => [0.1, 0.3, 0.5, 0.7, 0.9].filter((t) => seen(x, h * t)).length;
  // 絵の縁からわずかにのぞくだけの本は、刷りずれに見えるので置かない。縁で切れて短く残る線や帯も引かない
  if (![0.15, 0.5, 0.85].some((x) => shown(w * x))) return '';
  const [l, r] = [0, w].map((x) => (shown(x) > 1 ? 1.5 : -1));
  const whole = (y) => l > 0 && r > 0 && [0, 0.5, 1].every((t) => seen(w * t, y));
  const band = (top, height, fill = line, inset = 0) => {
    if (whole(h * (top + height / 2))) box(ctx, fill, w * inset, h * top, w * (1 - inset * 2), Math.max(2, h * height));
  };
  const t = whole(-2) && whole(h * 0.08) ? 3 : -1;
  box(ctx, ink.bg, -l, -t, w + l + r, h + t); // 本と本の境い目
  box(ctx, color, 0, 0, w, h);
  const kind = i ? Math.floor(rnd(i, 5) * 8) : 6; // 最初の 1 冊は「1」の先に掛かる。帯が穴や切れ端に見えるので、帯の無い 6 にする
  const slip = kind % 3 === 0; // 題箋を貼る
  for (const label of labels) {
    const length = cells(ctx, label).reduce((sum, [, long]) => sum + long, 0);
    const size = Math.min(w * 0.62, h * 0.15, (h * 0.55) / length);
    if (size < 13) continue;
    const [half, long] = [size * (slip ? 0.72 : 0.5), size * length];
    // 絵の縁でも、数字の細いくぼみでも字が欠けない高さを探す。無ければ刷らない
    const y = [0.1, 0.16, 0.22, 0.28, 0.34, 0.4].map((t) => h * t).find((top) => top + long + size * 0.6 < h * 0.86
      && Array.from({ length: Math.ceil((long + size * 1.2) / 4) + 1 }, (_, k) => Math.min(top - size * 0.6 + k * 4, top + long + size * 0.6))
        .every((py) => [-1, -0.5, 0, 0.5, 1].every((t) => seen(w / 2 + (half + 2) * t, py))));
    if (y === undefined) continue;
    if (slip) box(ctx, line, w / 2 - half, y - size * 0.5, half * 2, long + size);
    vertical(ctx, label, w / 2, y, size, slip ? color : line);
    band(0.88, 0.02);
    return label;
  }
  if (kind === 0) { band(0.08, 0.02); band(0.9, 0.02); }
  if (kind === 1) [0.16, 0.34, 0.66, 0.84].forEach((t) => band(t, 0.016));
  if (kind === 3) { band(0.7, 0.3, color === ink.third ? ink.fg : ink.third); band(0.69, 0.012); }
  if (kind === 4 && w <= 24) band(0.12, 0.4, line, 0.4);
  if (kind === 4 || kind === 7) band(0.88, 0.02);
  if (kind === 5) { band(0.1, 0.05); band(0.86, 0.05); }
  return '';
}

/** 本棚。実際の冊数か、幅に入るだけの本を、左上から古い順に並べる。back は棚の奥の色 */
function shelves(w, h, most, stats, ink, back, inside = () => true) {
  const canvas = canvasOf(w, h);
  const ctx = canvas.getContext('2d');
  box(ctx, back, 0, 0, w, h);
  const rows = Math.min(most, Math.ceil(stats.total / 15));
  const [pitch, board] = [h / rows, h * 0.014];
  const per = Math.floor(Math.min(stats.total / rows, w / (pitch * 0.125)));
  const months = stats.timeline?.monthly.filter(Boolean) ?? [];
  const sum = months.reduce((a, b) => a + b, 0);
  const all = [...Array(per * rows).keys()];
  const hot = new Set([...all].sort((a, b) => rnd(a, 6) - rnd(b, 6)).slice(0, Math.round(all.length * (stats.genres?.topShare ?? 0.3))));
  // 背には、ジャンル名と著者名を 1 度ずつ刷る。1 位のジャンルだけは、段ごとに 1 度
  const [best, ...genres] = stats.genres?.list.map((g) => g.name) ?? [];
  const authors = stats.authors?.top.map((a) => a.name).filter((name) => name !== GETA) ?? [];
  const names = [...authors.flatMap((name, i) => [name, genres[i]]), ...genres.slice(authors.length)].filter(Boolean);
  for (let r = 0; r < rows; r++) {
    const floor = pitch * (r + 1) - board;
    const row = all.slice(r * per, (r + 1) * per).map((i) => {
      let month = 0;
      for (let left = ((i + 0.5) / all.length) * sum; left > months[month]; month++) left -= months[month];
      const tall = months.length ? months[month] / Math.max(...months) : 1;
      return { i, month, w: 0.6 + rnd(i, 2) ** 2 * 1.3, h: (pitch - board) * (0.62 + 0.29 * tall + rnd(i, 4) * 0.06), lean: 0 };
    });
    // 月の変わり目の何か所かは、最後の 1 冊が前の本に寄りかかる
    if (per > 8) row.forEach((b, k) => { if (k && row[k + 1] && row[k + 1].month !== b.month && rnd(b.month, 8) > 0.72) b.lean = 0.07 + rnd(b.month, 9) * 0.1; });
    const unit = (w - row.reduce((s, b) => s + b.h * Math.sin(b.lean), 0)) / row.reduce((s, b) => s + b.w, 0);
    const first = best ? [best] : [];
    let x = 0;
    for (const b of row) {
      const color = hot.has(b.i) ? ink.hot : rnd(b.i, 7) < 0.22 ? ink.third : ink.fg;
      ctx.save();
      ctx.translate(x + 1.5, floor - b.h * Math.cos(b.lean));
      ctx.rotate(-b.lean);
      const queue = color === ink.hot ? first : names;
      const printed = book(ctx, b.w * unit - 3, b.h, b.i, color, ink, queue, inside);
      ctx.restore();
      if (printed) queue.splice(queue.indexOf(printed), 1);
      x += b.w * unit + b.h * Math.sin(b.lean);
    }
    box(ctx, ink.bg, 0, floor, w, 2);
    box(ctx, ink.fg, 0, floor + 2, w, board);
  }
  return canvas;
}

/** 数字の形をした本棚を、字面の左上が x, y、高さが h になるように描く。縦には伸ばすが、横には伸ばさない。描いた幅を返す */
function numeral(ctx, value, x, y, w, h, rows, stats, ink) {
  setFont(ctx, 'num', 1000);
  Object.assign(ctx, { textAlign: 'left', textBaseline: 'alphabetic' });
  const m = ctx.measureText(value);
  const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const sy = h / m.actualBoundingBoxAscent;
  const sx = Math.min(w / wide, sy);
  const put = (to, dx, dy, k = 1) => {
    setFont(to, 'num', 1000);
    to.setTransform(sx * k, 0, 0, sy * k, m.actualBoundingBoxLeft * sx * k + dx, h * k + dy);
    to.fillText(value, 0, 0);
  };
  // 1/4 の大きさの字面で、ある点が数字の内側かを調べる
  const small = canvasOf((wide * sx) / 4, h / 4).getContext('2d');
  put(small, 0, 0, 0.25);
  const { data, width } = small.getImageData(0, 0, small.canvas.width, small.canvas.height);
  const inside = (px, py) => px >= 0 && px < width * 4 && data[(Math.floor(py / 4) * width + Math.floor(px / 4)) * 4 + 3] > 200;
  const art = shelves(wide * sx, h, rows, stats, ink, ink.fg, inside);
  const cut = art.getContext('2d');
  // 本の境い目が字の縁に切れ込まないよう、絵を 3px 細く切り抜き、下に 2.5px 太い字を敷く。円くずらすと、とがった先も割れない
  const around = (r, fn) => { for (let k = 0; k < 24; k++) fn(Math.cos((k * Math.PI) / 12) * r, Math.sin((k * Math.PI) / 12) * r); };
  cut.globalCompositeOperation = 'destination-in';
  around(3, (dx, dy) => put(cut, dx, dy));
  ctx.save();
  ctx.fillStyle = ink.fg;
  around(2.5, (dx, dy) => put(ctx, x + dx, y + dy));
  ctx.restore();
  ctx.drawImage(art, x, y);
  return wide * sx;
}

/** 紙の粒とインクの抜け */
function grain(ctx, w, h) {
  const tile = canvasOf(180, 180);
  const t = tile.getContext('2d');
  for (let i = 0; i < 2600; i++) {
    const s = 0.7 + rnd(i, 13) ** 8 * 0.8;
    box(t, i % 2 ? 'rgba(255,248,230,.13)' : 'rgba(20,10,0,.1)', rnd(i, 11) * 180, rnd(i, 12) * 180, s, s);
  }
  box(ctx, ctx.createPattern(tile, 'repeat'), 0, 0, w, h);
}

/** 帯に刷る事実。[前置き, 見せたい値] */
function factsOf({ genres, authors, rhythm, stars }, persona) {
  const when = rhythm && (hourBeside(persona, rhythm) || (rhythm.topSeason.clear && rhythm.topSeason.name));
  return [
    genres?.topShare && [`${genres.list[0].name}が`, percent(genres.topShare)],
    authors?.top[0].n > 1 && [`${authors.top[0].name}を`, `${authors.top[0].n}冊`],
    when && ['買うのは', when],
    stars && ['★5は', `${stars.five}冊`],
  ].filter(Boolean);
}

/**
 * シェア用の読書史カード
 * @param {'tall' | 'wide'} format
 * @param {{stats: object, persona: object, theme: object}} view
 */
export function drawPoster(ctx, format, { stats, persona, theme }) {
  const { w, h, pad, top, shelf, board, rows, spine: [bx, by], unit, lead } = FORMATS[format];
  const ink = theme.card;
  const tall = format === 'tall';
  const span = stats.span?.label ?? '';
  box(ctx, ink.bg, 0, 0, w, h);

  // 表紙。数字と「冊」が棚板に立ち、右上に称号の一言
  const right = (tall ? w : bx) - pad;
  setFont(ctx, 'serif', unit);
  const sign = ctx.measureText('冊');
  const free = right - pad - sign.actualBoundingBoxLeft - sign.actualBoundingBoxRight - unit * 0.14;
  const used = numeral(ctx, String(stats.total), pad, top, free, shelf - top, rows, stats, ink);
  mixed(ctx, '冊', pad + used + unit * 0.14, shelf - unit * 0.06, { size: unit / 0.86, color: ink.fg });
  const cut = persona.lead.search(/[、。]/) + 1;
  const lines = [persona.lead.slice(0, cut), persona.lead.slice(cut)];
  const fine = Math.min(lead, (shelf - top - unit * 1.1) / Math.max(lines[0].length, lines[1].length + 1.5));
  lines.forEach((line, i) => vertical(ctx, line, right - fine * (0.5 + i * 1.44), top + fine * i * 1.5, fine, ink.fg));

  // 帯と背
  box(ctx, ink.hot, 0, shelf, w, h - shelf);
  box(ctx, ink.fg, 0, shelf, w, board);
  box(ctx, ink.fg, bx, by, w - bx, h - by);
  const edge = tall ? 70 : pad;
  titled(ctx, persona.name, w - pad, by + edge, w - bx - pad * 1.7, h - by - edge * 2, ink.bg);

  const room = bx - pad * 2;
  const say = (value, y, size, max = room) => mixed(ctx, value, pad, y, { size, max, color: ink.onHot });
  const facts = factsOf(stats, persona);
  const foot = tall ? 1862 : 650;
  if (tall) {
    const [first = ['わたしの', '読書史'], ...rest] = facts;
    const label = wrap(ctx, first[0], room, 48);
    const others = rest.map((fact) => wrap(ctx, fact.join(''), room, 34));
    while (label.length + others.flat().length > 4) others.pop();
    // 下から積む。事実が少ないときの空きは、棚の下に集まる
    let y = 1666;
    for (const row of others.reverse()) {
      const size = fitted(ctx, 56, room, ...row);
      row.forEach((line, i) => say(line, y - (row.length - 1 - i) * 56, size));
      y -= 80 + (row.length - 1) * 56;
    }
    if (others.length) y -= 42;
    const big = fitted(ctx, 260, room, first[1]);
    say(first[1], y, big);
    setFont(ctx, 'num', big);
    y -= ctx.measureText('0').actualBoundingBoxAscent + 46;
    const size = fitted(ctx, 76, room, ...label);
    label.forEach((line, i) => say(line, y - (label.length - 1 - i) * 74, size));
    say(span, 1806, 40);
  } else {
    const said = facts.map((fact) => fact.join(''));
    const both = said.slice(0, 2).join('、') || 'わたしの読書史';
    // 名前が長くて 1 行に並ばないときは、1 つを 2 行目に回す。入りきらない事実は後ろから省く
    const pair = fitted(ctx, 58, room, both) >= 44;
    const others = said.slice(pair ? 2 : 1);
    const more = () => [others.join('、'), span].filter(Boolean).join('　');
    while (others.length > 1 && fitted(ctx, 30, room - 180, more()) < 24) others.pop();
    say(pair ? both : said[0], 602, 58);
    say(more(), foot, 30, room - 180);
  }
  setFont(ctx, 'sans', tall ? 28 : 20);
  Object.assign(ctx, { fillStyle: ink.onHot, textAlign: tall ? 'left' : 'right', textBaseline: 'alphabetic' });
  ctx.fillText('#KindleWrapped', tall ? pad : right, foot);
  grain(ctx, w, h);
}

/** 入口の見本と、称号のスライドに置く表紙。こちらの主役は題名で、総冊数は帯に刷る */
export function drawCover(canvas, { stats, persona, theme }) {
  const [w, h, obi, pad] = [800, 1200, 950, 44];
  Object.assign(canvas, { width: w, height: h });
  const ctx = canvas.getContext('2d');
  const ink = theme.card;
  const bx = persona.name.length > 2 ? 320 : 400;
  box(ctx, ink.bg, 0, 0, w, h);
  ctx.drawImage(shelves(bx, obi, 3, stats, ink, ink.bg), 0, 0);
  box(ctx, ink.fg, bx, 0, w - bx, obi);
  box(ctx, ink.bg, bx - 5, 0, 5, obi); // 背の折り目。背と同じ色の本が隣に来ても、境い目が残る
  titled(ctx, persona.name, w - pad, 60, w - bx - pad * 1.7, obi - 120, ink.bg);
  box(ctx, ink.hot, 0, obi, w, h - obi);
  box(ctx, ink.fg, 0, obi, w, 12);
  mixed(ctx, `${stats.total}冊`, pad, 1108, { size: 160, max: w - pad * 2, color: ink.onHot });
  mixed(ctx, `${stats.span?.label ? `${stats.span.label}の` : 'わたしの'}読書史`, pad, 1168, { size: 44, color: ink.onHot });
  grain(ctx, w, h);
}

/** 画像に出る文字のフォントを先に読み込む。Canvas は読み込みを待ってくれない。読めない書体があっても、端末の書体で続ける */
export const loadFonts = (...values) => {
  const chars = [...new Set(`${JSON.stringify(values)}0123456789.,–%冊年の読書史わたしが、を買うのは★深夜早朝昼夕方時台未満春夏秋冬#KindleWrapped`)].join('');
  return Promise.allSettled(Object.values(FONT).map((font) => document.fonts.load(font, chars)));
};
